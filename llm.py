import os
from openai import OpenAI
from pydantic import BaseModel
from dotenv import load_dotenv

load_dotenv()
client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))

class ExtractedTerms(BaseModel):
    price: int
    payment_terms_days: int
    delivery_time_days: int
    contract_length_months: int
    is_explicit_agreement: bool
    is_walkaway: bool

# UPDATE: Add history parameter
def extract_terms_from_message(user_message: str, current_terms: dict, history: list) -> dict:
    system_prompt = f"""
    You are a strict data extraction AI. Read the LATEST message from the human supplier and extract the numerical terms they are proposing.

    CURRENT TERMS ON THE TABLE: {current_terms}

    CRITICAL RULES:
    1. Extract the exact numbers the human proposes in their latest message. If they propose an astronomical or terrible number, extract it exactly as written.
    2. If the human selects one of the bot's proposed options (e.g., "Option B" or "the second one"), read the chat history to find the exact numbers for that specific option and extract them.
    3. If a specific term (price, payment, delivery, contract) is NOT mentioned in the human's latest message or option selection, keep the value from the CURRENT TERMS.
    4. INTENT: If the human explicitly agrees to a deal (e.g., "deal", "yes", "I accept"), set `is_explicit_agreement` to true. If they are proposing new numbers or haggling, set it to false.
    5. WALKAWAY: If the human explicitly refuses to negotiate, curses, or says they are leaving, set `is_walkaway` to true.
    """
    

    # We build the message array: System Prompt -> Past History -> New User Message
    messages =[{"role": "system", "content": system_prompt}]
    messages.extend(history)
    messages.append({"role": "user", "content": user_message})

    response = client.beta.chat.completions.parse(
        model="gpt-4o-mini",
        messages=messages,
        response_format=ExtractedTerms
    )
    return response.choices[0].message.parsed.model_dump()


# UPDATE: Add history parameter
def generate_bot_reply(decision: str, human_message: str, new_deal: dict | list, history: list) -> str:
    system_prompt = f"""
    You are an AI negotiation agent representing a buyer in a live chat interface.
    Your internal math engine evaluated the deal and decided to: {decision}.
    """
    
    if decision == "COUNTER":
        options_text = ""
        for i, deal in enumerate(new_deal):
            options_text += f"- Option {i+1}: Price ${deal['price']}, Net {deal['payment_terms_days']}, Delivery {deal['delivery_time_days']} days, {deal['contract_length_months']}-month contract.\n"

        system_prompt += f"""
        You are making a counter-offer using the MESO strategy. 
        You MUST present these exact 3 options to the supplier. DO NOT change the numbers:
        {options_text}
        
        Write a SHORT, conversational chat message. 
        DO NOT write an email. Just present the 3 options and ask which one they prefer.
        """
        
    elif decision == "ACCEPTED":
        system_prompt += f"You are accepting the deal! Write a short chat message confirming we have a deal on these terms: {new_deal[0]}."

    elif decision == "CLARIFYING":
        system_prompt += f"""
        The terms are mathematically acceptable, but the human was vague and didn't explicitly say "deal".
        Write a short, friendly chat message. Tell them you can accept those terms ({new_deal}), but ask them to confirm if they agree to the full package before we finalize.
        """

    elif decision == "OUT_OF_BOUNDS":
        system_prompt += f"""
        The human just proposed terms that are completely astronomical and mathematically unfeasible ({new_deal}). 
        They likely made a typo (e.g., adding an extra zero). 
        Write a short, friendly chat message asking them to double-check their numbers. Say something like "Did you mean to type that?" Do not propose any counter-offers yet.
        """

    elif decision == "REJECTED":
        system_prompt += "The terms are unacceptable. Politely but firmly reject the offer in a short chat message. Do NOT propose specific new terms. If the human was hostile or walked away, professionally acknowledge the end of the negotiation and bid them farewell."

    # Build the message array with history for natural conversation flow
    messages =[{"role": "system", "content": system_prompt}]
    messages.extend(history)
    messages.append({"role": "user", "content": human_message})

    response = client.chat.completions.create(
        model="gpt-4o-mini",
        messages=messages
    )
    return response.choices[0].message.content