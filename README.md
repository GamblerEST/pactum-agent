# Pactum Negotiation Agent 🤖🤝

## An autonomous, AI-powered negotiation agent built for the //kood JobFair 2026 Pactum Challenge.

### This project uses a Hybrid Architecture:

* The Ears/Mouth (LLM): Uses OpenAI gpt-4o-mini purely for Natural Language Processing and Intent Detection.

* The Brain (Math Engine): Uses a deterministic Python backend to score "Total Utility," calculate Multiple Equivalent Simultaneous Offers (MESO), and strictly enforce business walk-away limits without AI hallucinations.

### 🛠️ Prerequisites

Before you begin, make sure you have the following installed on your machine:

* Python 3.10+ (for the FastAPI backend)

* Node.js & npm (for the React/Vite frontend)

* An OpenAI API Key

### 🚀 How to Run Locally
#### Step 1: Start the Backend (Python/FastAPI)

Open a terminal and navigate to the backend folder (the root of this repo):
``` Bash

# 1. Create a virtual environment
python3 -m venv venv

# 2. Activate the virtual environment
# On Mac/Linux/WSL:
source venv/bin/activate
# On Windows (Command Prompt):
venv\Scripts\activate

# 3. Install the dependencies
pip install -r requirements.txt

# 4. Set up your API Key
# Create a file named `.env` in the root folder and add your key:
echo "OPENAI_API_KEY=sk-your-api-key-here" > .env

# 5. Start the backend server
uvicorn main:app --reload
```

The API is now running at http://localhost:8000. You can view the raw API docs at http://localhost:8000/docs.

#### Step 2: Start the Frontend (React/Vite)

Open a new, second terminal (keep the backend running in the first one), and navigate to the frontend folder:
```Bash

# 1. Go into the frontend directory
cd pactum-frontend

# 2. Install Node dependencies
npm install

# 3. Start the Vite development server
npm run dev
```

The UI is now running at http://localhost:5173.

### 💡 Features to Demo

Once the app is running in your browser, here are the core features you can test:

*    ⚙️ Live Configuration: Click the Gear icon in the top left to change the bot's targets, limits, and "Personality Strategy" (Aggressive, Balanced, Accommodating).

*    ⚖️ MESO Generation: Make a mediocre offer. Watch the bot mathematically calculate three different counter-offers that all hold the exact same utility score for the buyer.

*    🛡️ Intent Detection: Type "85 dollars". The bot will realize the math is good, but will enter a CLARIFYING state to ensure you agree to the full package before legally binding the contract.

*    🛑 Hostility Loop Protection: Curse at the bot or say "I'm walking away". The bot will instantly trigger a kill-switch, reject the deal, and permanently lock the chat.

*    📊 Post-Deal Analytics: Once a deal is Accepted (or Rejected), click the "View Negotiation Analytics" button to see a full history replay of how the Utility Score changed round-by-round.