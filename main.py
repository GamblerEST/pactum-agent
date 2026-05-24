from fastapi import FastAPI
from pydantic import BaseModel
from typing import List
from fastapi.middleware.cors import CORSMiddleware
import engine
import llm

app = FastAPI(title="Pactum Negotiation Agent")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], 
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class NegotiationState(BaseModel):
    price: float
    payment_terms_days: int
    delivery_time_days: int
    contract_length_months: int
    

# NEW: We define what a single chat message looks like
class ChatMessage(BaseModel):
    role: str # "user" or "assistant"
    content: str

# UPDATE: We add the history list to the request
class ChatRequest(BaseModel):
    message: str
    current_state: NegotiationState
    history: List[ChatMessage] =[] # Defaults to empty list if it's the first message
    config: engine.BuyerConfig | None = None
    strategy: str = "balanced"
    clarifying_rounds: int = 0

BUYER_CONFIG = engine.BuyerConfig(
    price=engine.TermConfig(target=80, limit=120, weight=0.50),
    payment_terms=engine.TermConfig(target=90, limit=15, weight=0.20),
    delivery_days=engine.TermConfig(target=7, limit=30, weight=0.15),
    contract_length=engine.TermConfig(target=6, limit=24, weight=0.15)
)

@app.post("/api/chat")
async def chat_endpoint(request: ChatRequest):
    current_dict = request.current_state.model_dump()
    active_config = request.config if request.config else BUYER_CONFIG
    
    # Convert Pydantic history objects into standard Python dicts for OpenAI
    chat_history = [{"role": msg.role, "content": msg.content} for msg in request.history]

    round_number = sum(1 for msg in chat_history if msg["role"] == "user") + 1
    
    print("\n--- 1. EXTRACTING TERMS ---")
    # We now pass the history into the extractor!
    extracted_offer = llm.extract_terms_from_message(request.message, current_dict, chat_history)
    print(f"Supplier is offering: {extracted_offer}")
    
    print("\n--- 2. EVALUATING UTILITY ---")
    # Extract the boolean (default to False just in case)
    human_agreed = extracted_offer.get("is_explicit_agreement", False) 
    human_walked = extracted_offer.get("is_walkaway", False)
    
    decision = engine.make_decision(extracted_offer, active_config, request.strategy, human_agreed, human_walked)
    print(f"Decision: {decision}")

    clarifying_rounds_to_return = 0
    if decision == "CLARIFYING":
        if request.clarifying_rounds >= 2:
            decision = "ACCEPTED"  # Auto-accept after 2 vague confirmations
        else:
            clarifying_rounds_to_return = request.clarifying_rounds + 1

    final_deals = [extracted_offer] 
    if decision == "COUNTER":
        print(f"\n--- 3. GENERATING MESO OFFERS (Round {round_number}) ---")
        final_deals = engine.generate_meso_offers(extracted_offer, active_config, request.strategy, round_number)
        for i, deal in enumerate(final_deals):
            print(f"Option {i+1} Utility: {engine.evaluate_offer(deal, active_config)} -> {deal}")
    
    print("\n--- 4. WRITING RESPONSE ---")
    # We also pass the history to the reply generator so it remembers the tone!
    bot_text = llm.generate_bot_reply(decision, request.message, final_deals, chat_history)
    print(f"Bot says: {bot_text}")

    deal_to_score = final_deals[0] if final_deals else extracted_offer

    return {
        "status": decision,
        "bot_message": bot_text,
        "proposed_deals": final_deals, 
        "utility_score": engine.evaluate_offer(deal_to_score, active_config),
        "clarifying_rounds": clarifying_rounds_to_return # <--- Send back to UI
    }