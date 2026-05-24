from pydantic import BaseModel

class TermConfig(BaseModel):
    target: float
    limit: float
    weight: float

class BuyerConfig(BaseModel):
    price: TermConfig
    payment_terms: TermConfig
    delivery_days: TermConfig
    contract_length: TermConfig

def normalize_score(current_value: float, target: float, limit: float, lower_is_better: bool) -> float:
    if lower_is_better:
        if current_value >= limit: return 0.0
        if current_value <= target: return 1.0
        return (limit - current_value) / (limit - target)
    else:
        if current_value <= limit: return 0.0
        if current_value >= target: return 1.0
        return (current_value - limit) / (target - limit)

def evaluate_offer(offer: dict, config: BuyerConfig) -> float:
    total_weight = config.price.weight + config.payment_terms.weight + config.delivery_days.weight + config.contract_length.weight
    if total_weight == 0: total_weight = 1.0

    price_score = normalize_score(offer["price"], config.price.target, config.price.limit, True)
    payment_score = normalize_score(offer["payment_terms_days"], config.payment_terms.target, config.payment_terms.limit, False)
    delivery_score = normalize_score(offer["delivery_time_days"], config.delivery_days.target, config.delivery_days.limit, True)
    length_score = normalize_score(offer["contract_length_months"], config.contract_length.target, config.contract_length.limit, True)

    total_score = (
        (price_score * config.price.weight) +
        (payment_score * config.payment_terms.weight) +
        (delivery_score * config.delivery_days.weight) +
        (length_score * config.contract_length.weight)
    )
    return round(total_score / total_weight, 3)

def make_decision(offer: dict, config: BuyerConfig, strategy: str = "balanced",  is_agreement: bool = False, is_walkaway: bool = False) -> str:
    if is_walkaway:
        return "REJECTED"
    score = evaluate_offer(offer, config)
    
    # Change the Accept Threshold based on the strategy
    thresholds = {
        "aggressive": 0.85,    # Very hard to please
        "balanced": 0.75,      # Standard
        "accommodating": 0.60  # Easy to please
    }
    oob_floors = {"aggressive": 0.15, "balanced": 0.10, "accommodating": 0.05}
    
    accept_threshold = thresholds.get(strategy, 0.75)
    oob_floor = oob_floors.get(strategy, 0.20)
    
    if score >= accept_threshold:
        if is_agreement:
            return "ACCEPTED"
        else:
            return "CLARIFYING"
    elif score <= oob_floor:
        return "OUT_OF_BOUNDS"
    else:
        return "COUNTER"
    
# Add this helper function to reverse the score back into a real-world number
def value_from_score(score: float, target: float, limit: float, lower_is_better: bool) -> float:
    score = max(0.0, min(1.0, score)) # Keep score between 0 and 1
    if lower_is_better:
        return limit - score * (limit - target)
    else:
        return limit + score * (target - limit)

def generate_meso_offers(supplier_offer: dict, config: BuyerConfig, strategy: str = "balanced", round_number: int = 1) -> list[dict]:
    push_factors = {
        "aggressive": 0.80,    
        "balanced": 0.50,      
        "accommodating": 0.25  
    }
    base_push = push_factors.get(strategy, 0.50)
    
    # Increase push by 5% per round to harden position over time
    push = min(base_push + (round_number - 1) * 0.05, 1.0)
    
    # What is the minimum score we need to accept a deal?
    thresholds = {"aggressive": 0.85, "balanced": 0.75, "accommodating": 0.60}
    min_accept = thresholds.get(strategy, 0.75)

    target_utility = 0.0
    balanced = {}

    pull = 1.0 - push

    # SAFETY NET LOOP: Keep pushing toward our targets until the utility is acceptable!
    while target_utility < min_accept and push <= 1.0:
        pull = 1.0 - push
        
        # Option 1: The Baseline Offer
        balanced = {
            "price": round(supplier_offer["price"] * pull + config.price.target * push),
            "payment_terms_days": round(supplier_offer["payment_terms_days"] * pull + config.payment_terms.target * push),
            "delivery_time_days": round(supplier_offer["delivery_time_days"] * pull + config.delivery_days.target * push),
            "contract_length_months": round(supplier_offer["contract_length_months"] * pull + config.contract_length.target * push)
        }
        
        target_utility = evaluate_offer(balanced, config)
        
        # If the score is still too low, increase our push factor by 5% and recalculate!
        push += 0.05 

    # --- Option 2: Price-Focused ---
    price_b = round(supplier_offer["price"] * (pull * 0.5) + config.price.target * (1 - pull * 0.5))
    p_score_b = normalize_score(price_b, config.price.target, config.price.limit, True)
    d_score = normalize_score(balanced["delivery_time_days"], config.delivery_days.target, config.delivery_days.limit, True)
    l_score = normalize_score(balanced["contract_length_months"], config.contract_length.target, config.contract_length.limit, True)
    
    current_sum = (p_score_b * config.price.weight) + (d_score * config.delivery_days.weight) + (l_score * config.contract_length.weight)

    total_weight = config.price.weight + config.payment_terms.weight + config.delivery_days.weight + config.contract_length.weight
    if total_weight == 0: total_weight = 1.0
    target_raw_sum = target_utility * total_weight
    
    pay_weight = config.payment_terms.weight if config.payment_terms.weight > 0 else 0.01

    required_pay_score = (target_raw_sum - current_sum) / pay_weight
    
    option_b = {
        "price": price_b,
        "payment_terms_days": round(value_from_score(required_pay_score, config.payment_terms.target, config.payment_terms.limit, False)),
        "delivery_time_days": balanced["delivery_time_days"],
        "contract_length_months": balanced["contract_length_months"]
    }

    # Option 3: Operations-Focused (Short contract, adjusting delivery time)
    length_c = config.contract_length.target
    l_score_c = normalize_score(length_c, config.contract_length.target, config.contract_length.limit, True)
    p_score_c = normalize_score(balanced["price"], config.price.target, config.price.limit, True)
    pay_score_c = normalize_score(balanced["payment_terms_days"], config.payment_terms.target, config.payment_terms.limit, False)
    
    current_sum_c = (p_score_c * config.price.weight) + (pay_score_c * config.payment_terms.weight) + (l_score_c * config.contract_length.weight)

    del_weight = config.delivery_days.weight if config.delivery_days.weight > 0 else 0.01
    required_del_score_c = (target_raw_sum - current_sum_c) / del_weight

    option_c = {
        "price": balanced["price"],
        "payment_terms_days": balanced["payment_terms_days"],
        "delivery_time_days": round(value_from_score(required_del_score_c, config.delivery_days.target, config.delivery_days.limit, True)),
        "contract_length_months": round(length_c)
    }

    return[balanced, option_b, option_c]