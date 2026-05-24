import { useState, useRef, useEffect } from 'react'
import PropTypes from 'prop-types'

// Helper: resolve deal status to badge classes used in the sidebar (fixes nested ternaries ln 244-247)
function getStatusBadgeClasses(status) {
  if (status === 'ACCEPTED') return 'bg-green-900/40 text-green-400 border border-green-800/50';
  if (status === 'REJECTED') return 'bg-red-900/40 text-red-400 border border-red-800/50';
  if (status === 'CLARIFYING') return 'bg-yellow-900/40 text-yellow-400 border border-yellow-800/50';
  if (status === 'OUT_OF_BOUNDS') return 'bg-orange-900/40 text-orange-400 border border-orange-800/50';
  return 'bg-blue-900/40 text-blue-400 border border-blue-800/50';
}

// Helper: resolve deal status to dot color (fixes nested ternary ln 248)
function getStatusDotColor(status) {
  if (status === 'ACCEPTED') return 'bg-green-400';
  if (status === 'REJECTED') return 'bg-red-400';
  if (status === 'CLARIFYING') return 'bg-yellow-400';
  if (status === 'OUT_OF_BOUNDS') return 'bg-orange-400';
  return 'bg-blue-400';
}

// Helper: resolve deal status to pill classes used in the replay modal (fixes nested ternaries ln 197-199)
function getStatusPillClasses(status) {
  if (status === 'ACCEPTED') return 'bg-green-900/50 text-green-400';
  if (status === 'REJECTED') return 'bg-red-900/50 text-red-400';
  if (status === 'CLARIFYING') return 'bg-yellow-900/50 text-yellow-400';
  if (status === 'OUT_OF_BOUNDS') return 'bg-orange-900/50 text-orange-400';
  return 'bg-blue-900/50 text-blue-400';
}

// Helper: resolve utility score to text color (fixes nested ternary ln 283)
function getScoreColor(score) {
  if (score >= 75) return '#4ade80';
  if (score < 30) return '#f87171';
  return '#60a5fa';
}

// Helper: resolve utility score to bar background color (fixes nested ternary ln 290)
function getScoreBarColor(score) {
  if (score >= 75) return '#22c55e';
  if (score < 30) return '#ef4444';
  return '#3b82f6';
}

// Helper: resolve strategy to accept threshold value (fixes nested ternary ln 295)
function getAcceptThreshold(strategy) {
  if (strategy === 'aggressive') return 85;
  if (strategy === 'accommodating') return 60;
  return 75;
}

// MESO option cards component — shown in chat when bot status is COUNTER
function MesoCards({ deals, onSelect }) {
  const labels = ['Option A', 'Option B', 'Option C'];
  const descriptions = ['Balanced', 'Price-focused', 'Operations-focused'];
  return (
    <div className="flex flex-col gap-2 mt-3">
      {deals.map((deal, i) => (
        <button
          key={labels[i]}
          onClick={() => onSelect(labels[i], deal)}
          className="text-left rounded-xl p-4 border transition-all hover:border-blue-500/60 hover:bg-blue-950/30 group"
          style={{ background: '#0f1117', borderColor: '#2a3347' }}
        >
          <div className="flex justify-between items-center mb-2">
            <span className="text-xs font-bold uppercase tracking-widest" style={{ color: '#2563eb' }}>{labels[i]}</span>
            <span className="text-xs" style={{ color: '#4a5568' }}>{descriptions[i]}</span>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
            <div><span style={{ color: '#6b7a99' }}>Price</span> <span className="font-semibold tabular-nums" style={{ color: '#e8ecf4' }}>${deal.price}</span></div>
            <div><span style={{ color: '#6b7a99' }}>Payment</span> <span className="font-semibold tabular-nums" style={{ color: '#e8ecf4' }}>Net {deal.payment_terms_days}</span></div>
            <div><span style={{ color: '#6b7a99' }}>Delivery</span> <span className="font-semibold tabular-nums" style={{ color: '#e8ecf4' }}>{deal.delivery_time_days}d</span></div>
            <div><span style={{ color: '#6b7a99' }}>Contract</span> <span className="font-semibold tabular-nums" style={{ color: '#e8ecf4' }}>{deal.contract_length_months}mo</span></div>
          </div>
        </button>
      ))}
    </div>
  );
}

MesoCards.propTypes = {
  deals: PropTypes.arrayOf(PropTypes.shape({
    price: PropTypes.number.isRequired,
    payment_terms_days: PropTypes.number.isRequired,
    delivery_time_days: PropTypes.number.isRequired,
    contract_length_months: PropTypes.number.isRequired,
  })).isRequired,
  onSelect: PropTypes.func.isRequired,
};

export default function App() {
  // 1. App State
  const [messages, setMessages] = useState([
    { role: 'assistant', content: "Hi! I am the AI procurer for Pactum. What is your initial offer to sell us your goods?" }
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  
  // The terms currently on the table
  const [currentState, setCurrentState] = useState({
    price: 120.0,
    payment_terms_days: 15,
    delivery_time_days: 30,
    contract_length_months: 24
  });
  
  const [utilityScore, setUtilityScore] = useState(0);
  const [dealStatus, setDealStatus] = useState("PENDING");

  // NEW: Bot Configuration State
  const[showReplay, setShowReplay] = useState(false);
  const [turnHistory, setTurnHistory] = useState([]);
  const [showConfig, setShowConfig] = useState(false);
  const [strategy, setStrategy] = useState("balanced"); // "aggressive", "balanced", or "accommodating"
  const[clarifyingRounds, setClarifyingRounds] = useState(0);
  const [buyerConfig, setBuyerConfig] = useState({
    price: { target: 80, limit: 120, weight: 0.50 },
    payment_terms: { target: 90, limit: 15, weight: 0.20 },
    delivery_days: { target: 7, limit: 30, weight: 0.15 },
    contract_length: { target: 6, limit: 24, weight: 0.15 }
  });

  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Handle changes in the settings modal
  const handleConfigChange = (term, field, value) => {
    setBuyerConfig(prev => ({
      ...prev,
      // Prefer Number.parseFloat over parseFloat (fixes ln 44)
      [term]: { ...prev[term], [field]: Number.parseFloat(value) || 0 }
    }));
  };

  // 2. The API Call
  // Delegates to submitMessage which holds all shared fetch/state logic
  const sendMessage = (e) => {
    e.preventDefault();
    if (!input.trim()) return;
    submitMessage(input, messages);
  };

  // Shared API call logic used by both sendMessage and handleOptionSelect
  const submitMessage = async (msgText, msgHistory) => {
    const userMsg = { role: 'user', content: msgText };
    const newMessages = [...msgHistory, userMsg];
    setMessages(newMessages);
    setInput("");
    setIsLoading(true);
    try {
      const response = await fetch("http://localhost:8000/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: msgText,
          current_state: currentState,
          history: newMessages.slice(1, -1),
          config: buyerConfig, // <--- NEW: Send the custom rules to the backend!
            strategy: strategy,
            clarifying_rounds: clarifyingRounds 
        })
      });
      const data = await response.json();
      setClarifyingRounds(data.clarifying_rounds || 0);
      const assistantMsg = { role: 'assistant', content: data.bot_message };
      if (data.status === 'COUNTER' && data.proposed_deals?.length === 3) {
        assistantMsg.deals = data.proposed_deals;
      }
      setMessages([...newMessages, assistantMsg]);
      if (data.proposed_deals && data.proposed_deals.length > 0) {
        setCurrentState(data.proposed_deals[0]);
      }
      setUtilityScore(Math.round(data.utility_score * 100) || 0);
      setDealStatus(data.status);
      const currentRoundScore = Math.round(data.utility_score * 100) || 0;
      const currentRoundDeal = data.proposed_deals?.length > 0 ? data.proposed_deals[0] : currentState;
      setTurnHistory(prev => [...prev, {
        round: prev.length + 1,
        humanMessage: msgText,
        botStatus: data.status,
        score: currentRoundScore,
        terms: currentRoundDeal
      }]);
    } catch (error) {
      console.error("API Error:", error);
      const userMsg = { role: 'user', content: msgText };
      const newMessages = [...msgHistory, userMsg];
      setMessages([...newMessages, { role: 'assistant', content: "Error connecting to backend." }]);
    } finally {
      setIsLoading(false);
    }
  };

  // Clicking a MESO card auto-sends the selected option
  const handleOptionSelect = (label, deal) => {
    const msg = `${label}: $${deal.price}, Net ${deal.payment_terms_days}, ${deal.delivery_time_days} day delivery, ${deal.contract_length_months} month contract`;
    submitMessage(msg, messages);
  };

  // 3. The UI
  return (
    <div className="flex h-screen font-sans relative" style={{ background: '#0f1117', fontFamily: "'DM Sans', 'Helvetica Neue', sans-serif" }}>
      
      {/* --- NEW: SETTINGS MODAL --- */}
      {showConfig && (
        <div className="absolute inset-0 bg-black/70 z-50 flex items-center justify-center backdrop-blur-md">
          <div className="p-8 rounded-xl shadow-2xl w-full max-w-2xl border" style={{ background: '#161b27', borderColor: '#2a3347' }}>
            <h2 className="text-xl font-semibold mb-1" style={{ color: '#e8ecf4', letterSpacing: '-0.02em' }}>Configure Agent Constraints</h2>
            <p className="mb-6 text-sm" style={{ color: '#6b7a99' }}>Set the mathematical limits for the autonomous negotiation engine.</p>

            {/* NEW: STRATEGY DROPDOWN */}
            <div className="mb-6 p-4 rounded-lg border" style={{ background: '#1c2335', borderColor: '#2a3347' }}>
              {/* Label associated with control via htmlFor + matching id (fixes ln 114) */}
              <label htmlFor="strategy-select" className="block text-xs font-bold mb-2 uppercase tracking-widest" style={{ color: '#6b7a99' }}>Bot Strategy / Personality</label>
              <select 
                id="strategy-select"
                value={strategy} 
                onChange={(e) => setStrategy(e.target.value)}
                className="w-full rounded-lg p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                style={{ background: '#0f1117', border: '1px solid #2a3347', color: '#c5cde0' }}
              >
                <option value="aggressive">Aggressive — Fights hard for targets, accepts at 85%</option>
                <option value="balanced">Balanced — Meets in the middle, accepts at 75%</option>
                <option value="accommodating">Accommodating — Closes deals fast, accepts at 60%</option>
              </select>
            </div>
            
            <div className="grid grid-cols-3 gap-4 mb-3 text-xs font-bold uppercase tracking-widest" style={{ color: '#4a5568' }}>
              <div>Negotiation Term</div>
              <div>Ideal Target (Goal)</div>
              <div>Walk-away Limit (Dealbreaker)</div>
            </div>
            
            <div className="space-y-3">
              {/* Price */}
              <div className="grid grid-cols-3 gap-4 items-center p-3 rounded-lg" style={{ background: '#1c2335' }}>
                <div className="text-sm font-semibold" style={{ color: '#c5cde0' }}>Price ($)</div>
                <input type="number" value={buyerConfig.price.target} onChange={e => handleConfigChange('price', 'target', e.target.value)} className="rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" style={{ background: '#0f1117', border: '1px solid #2a3347', color: '#e8ecf4' }} />
                <input type="number" value={buyerConfig.price.limit} onChange={e => handleConfigChange('price', 'limit', e.target.value)} className="rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" style={{ background: '#0f1117', border: '1px solid #2a3347', color: '#e8ecf4' }} />
              </div>
              {/* Payment */}
              <div className="grid grid-cols-3 gap-4 items-center p-3 rounded-lg" style={{ background: '#1c2335' }}>
                <div className="text-sm font-semibold" style={{ color: '#c5cde0' }}>Payment (Days)</div>
                <input type="number" value={buyerConfig.payment_terms.target} onChange={e => handleConfigChange('payment_terms', 'target', e.target.value)} className="rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" style={{ background: '#0f1117', border: '1px solid #2a3347', color: '#e8ecf4' }} />
                <input type="number" value={buyerConfig.payment_terms.limit} onChange={e => handleConfigChange('payment_terms', 'limit', e.target.value)} className="rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" style={{ background: '#0f1117', border: '1px solid #2a3347', color: '#e8ecf4' }} />
              </div>
              {/* Delivery */}
              <div className="grid grid-cols-3 gap-4 items-center p-3 rounded-lg" style={{ background: '#1c2335' }}>
                <div className="text-sm font-semibold" style={{ color: '#c5cde0' }}>Delivery (Days)</div>
                <input type="number" value={buyerConfig.delivery_days.target} onChange={e => handleConfigChange('delivery_days', 'target', e.target.value)} className="rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" style={{ background: '#0f1117', border: '1px solid #2a3347', color: '#e8ecf4' }} />
                <input type="number" value={buyerConfig.delivery_days.limit} onChange={e => handleConfigChange('delivery_days', 'limit', e.target.value)} className="rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" style={{ background: '#0f1117', border: '1px solid #2a3347', color: '#e8ecf4' }} />
              </div>
              {/* Length */}
              <div className="grid grid-cols-3 gap-4 items-center p-3 rounded-lg" style={{ background: '#1c2335' }}>
                <div className="text-sm font-semibold" style={{ color: '#c5cde0' }}>Contract (Months)</div>
                <input type="number" value={buyerConfig.contract_length.target} onChange={e => handleConfigChange('contract_length', 'target', e.target.value)} className="rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" style={{ background: '#0f1117', border: '1px solid #2a3347', color: '#e8ecf4' }} />
                <input type="number" value={buyerConfig.contract_length.limit} onChange={e => handleConfigChange('contract_length', 'limit', e.target.value)} className="rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" style={{ background: '#0f1117', border: '1px solid #2a3347', color: '#e8ecf4' }} />
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button onClick={() => setShowConfig(false)} className="text-sm font-semibold px-6 py-2.5 rounded-lg transition-colors" style={{ background: '#2563eb', color: '#fff' }}>Save Configuration</button>
            </div>
          </div>
        </div>
      )}

      {/* --- REPLAY / ANALYTICS MODAL --- */}
      {showReplay && (
        <div className="absolute inset-0 bg-black/70 z-50 flex items-center justify-center backdrop-blur-md p-8">
          <div className="p-8 rounded-xl shadow-2xl w-full max-w-4xl border max-h-full flex flex-col" style={{ background: '#161b27', borderColor: '#2a3347' }}>
            <div className="flex justify-between items-center mb-6">
              <div>
                <h2 className="text-xl font-semibold" style={{ color: '#e8ecf4', letterSpacing: '-0.02em' }}>Negotiation Replay & Analytics</h2>
                <p className="text-sm mt-0.5" style={{ color: '#6b7a99' }}>Step-by-step breakdown of how the deal evolved.</p>
              </div>
              <button onClick={() => setShowReplay(false)} className="transition-colors p-1.5 rounded-lg" style={{ color: '#6b7a99' }}>
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
              </button>
            </div>
            
            <div className="overflow-y-auto pr-2 space-y-4 flex-1">
              {/* Use turn.round as stable key instead of array index (fixes ln 183) */}
              {turnHistory.map((turn) => (
                <div key={turn.round} className="border rounded-xl p-5 relative" style={{ background: '#1c2335', borderColor: '#2a3347' }}>
                  <div className="absolute -left-3 -top-3 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shadow-md" style={{ background: '#2563eb', color: '#fff' }}>
                    {turn.round}
                  </div>
                  
                  <div className="flex gap-6">
                    {/* Left: What Happened */}
                    <div className="w-1/2 border-r pr-6" style={{ borderColor: '#2a3347' }}>
                      <p className="text-xs font-bold uppercase tracking-widest mb-2" style={{ color: '#4a5568' }}>Human Offered:</p>
                      <p className="p-3 rounded-lg text-sm italic mb-4" style={{ background: '#0f1117', color: '#9aa3b8' }}>"{turn.humanMessage}"</p>
                      
                      <p className="text-xs font-bold uppercase tracking-widest mb-2" style={{ color: '#4a5568' }}>Bot Response:</p>
                      {/* Extracted nested ternary via getStatusPillClasses helper (fixes ln 197-199) */}
                      <span className={`px-3 py-1 rounded text-xs font-bold tracking-wider ${getStatusPillClasses(turn.botStatus)}`}>
                        {turn.botStatus.replaceAll('_', ' ')}
                      </span>
                    </div>

                    {/* Right: The Math */}
                    <div className="w-1/2 pl-2">
                      <div className="flex justify-between items-end mb-2">
                        <p className="text-xs font-bold uppercase tracking-widest" style={{ color: '#4a5568' }}>Resulting Utility Score</p>
                        <p className={`font-bold text-lg ${turn.score >= 75 ? 'text-green-400' : 'text-blue-400'}`}>{turn.score}%</p>
                      </div>
                      <div className="w-full rounded-full h-1.5 mb-4" style={{ background: '#0f1117' }}>
                        <div className={`h-1.5 rounded-full ${turn.score >= 75 ? 'bg-green-500' : 'bg-blue-500'}`} style={{ width: `${turn.score}%` }}></div>
                      </div>
                      
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <div><span style={{ color: '#6b7a99' }}>Price:</span> <span className="font-semibold" style={{ color: '#c5cde0' }}>${turn.terms.price}</span></div>
                        <div><span style={{ color: '#6b7a99' }}>Payment:</span> <span className="font-semibold" style={{ color: '#c5cde0' }}>Net {turn.terms.payment_terms_days}</span></div>
                        <div><span style={{ color: '#6b7a99' }}>Delivery:</span> <span className="font-semibold" style={{ color: '#c5cde0' }}>{turn.terms.delivery_time_days}d</span></div>
                        <div><span style={{ color: '#6b7a99' }}>Contract:</span> <span className="font-semibold" style={{ color: '#c5cde0' }}>{turn.terms.contract_length_months}mo</span></div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* LEFT SIDE: The Agent's Brain */}
      <div className="w-1/3 flex flex-col justify-center relative p-8" style={{ background: '#161b27', borderRight: '1px solid #2a3347' }}>
        
        {/* Settings Button */}
        <button onClick={() => setShowConfig(true)} className="absolute top-6 right-6 p-2 rounded-lg transition-colors" style={{ color: '#6b7a99' }}>
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
        </button>

        <div className="mb-1 text-xs font-bold uppercase tracking-widest" style={{ color: '#2563eb' }}>Pactum</div>
        <h2 className="text-xl font-semibold mb-1" style={{ color: '#e8ecf4', letterSpacing: '-0.02em' }}>Agent Dashboard</h2>
        <p className="text-sm mb-8" style={{ color: '#6b7a99' }}>Live analysis of the current negotiation.</p>
        
        {/* Deal Status Badge */}
        <div className="mb-6">
          {/* Extracted nested ternaries via getStatusBadgeClasses + getStatusDotColor (fixes ln 244-248) */}
          <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold tracking-widest uppercase ${getStatusBadgeClasses(dealStatus)}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${getStatusDotColor(dealStatus)}`}></span>
            {dealStatus.replaceAll('_', ' ')}
          </span>
          <p className="text-xs mt-2.5 uppercase tracking-widest font-semibold" style={{ color: '#4a5568' }}>
            Strategy: {strategy}
          </p>
        </div>

        {/* Live Terms */}
        <div className="rounded-xl p-5 mb-6 border" style={{ background: '#1c2335', borderColor: '#2a3347' }}>
          <h3 className="text-xs font-bold uppercase tracking-widest mb-4" style={{ color: '#4a5568' }}>Terms on the Table</h3>
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-sm" style={{ color: '#6b7a99' }}>Price</span>
              <span className="text-sm font-semibold tabular-nums" style={{ color: '#e8ecf4' }}>${currentState.price}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm" style={{ color: '#6b7a99' }}>Payment Terms</span>
              <span className="text-sm font-semibold tabular-nums" style={{ color: '#e8ecf4' }}>Net {currentState.payment_terms_days}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm" style={{ color: '#6b7a99' }}>Delivery</span>
              <span className="text-sm font-semibold tabular-nums" style={{ color: '#e8ecf4' }}>{currentState.delivery_time_days} days</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm" style={{ color: '#6b7a99' }}>Contract Length</span>
              <span className="text-sm font-semibold tabular-nums" style={{ color: '#e8ecf4' }}>{currentState.contract_length_months} mo</span>
            </div>
          </div>
        </div>

        {/* Utility Score Progress Bar */}
        <div>
          <div className="flex justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-widest" style={{ color: '#6b7a99' }}>Utility Score</span>
            {/* Extracted nested ternary via getScoreColor helper (fixes ln 283) */}
            <span className="text-sm font-bold tabular-nums" style={{ color: getScoreColor(utilityScore) }}>{utilityScore}%</span>
          </div>
          <div className="w-full rounded-full h-2" style={{ background: '#0f1117' }}>
            <div 
              className="h-2 rounded-full transition-all duration-1000"
              style={{ width: `${utilityScore}%`, background: getScoreBarColor(utilityScore) }}
            ></div>
          </div>
          <p className="text-xs mt-2 text-center" style={{ color: '#4a5568' }}>
            {/* Extracted nested ternary via getAcceptThreshold helper (fixes ln 295) */}
            Accept threshold: {getAcceptThreshold(strategy)}%
          </p>
        </div>

        {/* View Replay Button */}
        {turnHistory.length > 0 && (
          <div className="mt-6">
            <button 
              onClick={() => setShowReplay(true)}
              className="w-full py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors border"
              style={{ background: '#1c2335', borderColor: '#2a3347', color: '#7c8db5' }}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"></path></svg>
              View Negotiation Analytics
            </button>
          </div>
        )}
      </div>

      {/* RIGHT SIDE: The Chat Interface */}
      <div className="w-2/3 flex flex-col" style={{ background: '#0f1117' }}>
        <div className="px-6 py-4 border-b z-10" style={{ background: '#161b27', borderColor: '#2a3347' }}>
          <h1 className="text-sm font-semibold" style={{ color: '#9aa3b8' }}>Chat with Supplier (Human)</h1>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {/* Compound key role+idx avoids using bare array index (fixes ln 322) */}
          {messages.map((msg, idx) => (
            <div key={`${msg.role}-${idx}`} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              {msg.deals ? (
                // COUNTER message: intro line + structured MESO cards
                <div className="max-w-[80%] rounded-2xl rounded-bl-sm px-4 py-3 text-sm border" style={{ background: '#1c2335', borderColor: '#2a3347', color: '#c5cde0' }}>
                  <p className="whitespace-pre-wrap">{msg.content.split('\n')[0]}</p>
                  <MesoCards deals={msg.deals} onSelect={handleOptionSelect} />
                </div>
              ) : (
                <div className={`max-w-[70%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap
                  ${msg.role === 'user' 
                    ? 'rounded-br-sm text-white' 
                    : 'rounded-bl-sm border'}`}
                  style={msg.role === 'user' 
                    ? { background: '#2563eb', color: '#fff' }
                    : { background: '#1c2335', borderColor: '#2a3347', color: '#c5cde0' }}
                >
                  {msg.content}
                </div>
              )}
            </div>
          ))}
          {isLoading && (
            <div className="flex justify-start">
              <div className="rounded-2xl rounded-bl-sm px-4 py-3 text-sm border" style={{ background: '#1c2335', borderColor: '#2a3347', color: '#6b7a99' }}>
                <span className="animate-pulse">Agent is thinking and doing math...</span>
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        <div className="px-6 py-4 border-t" style={{ background: '#161b27', borderColor: '#2a3347' }}>
          <form onSubmit={sendMessage} className="flex gap-3 max-w-4xl mx-auto">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isLoading || dealStatus === 'ACCEPTED' || dealStatus === 'REJECTED'}
              placeholder={
                dealStatus === 'ACCEPTED' ? "Deal finalized." : 
                dealStatus === 'REJECTED' ? "Negotiation ended." :  
                "Type your offer here..."
              }
              className="flex-1 rounded-xl px-5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 transition-all"
              style={{ background: '#1c2335', border: '1px solid #2a3347', color: '#e8ecf4' }}
            />
            <button 
              type="submit" 
              disabled={isLoading || !input.trim() || dealStatus === 'ACCEPTED' || dealStatus === 'REJECTED'}
              className="rounded-xl px-6 py-3 text-sm font-semibold transition-colors disabled:opacity-40"
              style={{ background: '#2563eb', color: '#fff' }}
            >
              Send
            </button>
          </form>
        </div>
      </div>

    </div>
  )
}