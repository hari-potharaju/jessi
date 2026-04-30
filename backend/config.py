import os
from dotenv import load_dotenv

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), "../../.env"))

SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "")
ADZUNA_APP_ID = os.getenv("ADZUNA_APP_ID", "")
ADZUNA_APP_KEY = os.getenv("ADZUNA_APP_KEY", "")
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
GROQ_API_KEY      = os.getenv("GROQ_API_KEY", "")
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")

# Hari's default preferences (seeded on first run, editable in Settings)
DEFAULT_PREFERENCES = {
    "job_categories": [
        "Data Journalist",
        "Data Analyst",
        "Data Scientist",
        "Associate Product Manager",
        "Product Analytics",
        "ESG Analyst",
        "Civic Tech",
        "Creator Analytics",
        "Research Analyst",
    ],
    "target_companies": [
        "New York Times", "Washington Post", "Reuters", "Bloomberg",
        "Spotify", "Netflix", "Apple", "Google", "Meta", "Airbnb",
        "The Athletic", "FiveThirtyEight", "ProPublica", "The Pudding",
        "Axios", "Politico", "Vox Media", "The Markup",
    ],
    "negative_list": [
        "Cognizant", "Infosys", "Wipro", "TCS", "Accenture",
        "staffing agency", "recruiting firm",
    ],
    "cities": ["New York", "Remote", "San Francisco"],
    "score_threshold": 60,
    "custom_keywords": ["data journalism", "data analysis", "product analytics"],
    "experience_levels": ["Entry level", "Associate", "Mid-level"],
    "job_types": ["Full-time", "Contract", "Fellowship", "Rotational program"],
    "remote_preference": "Hybrid ok",
    "nl_want": "product management at startups, mission-driven orgs, AI-adjacent roles, data with communication and strategy, impact work, interesting niche opportunities",
    "nl_dont_want": "FAANG, pure technical execution, large corporations, generic data analyst roles, consulting firms",
    "resume_text": "",
    # Qualifier agent fields
    "education_level": "Bachelor's",
    "max_experience_years": 1,
    "disqualify_titles": ["Senior", "Staff", "Principal", "Director", "VP", "Lead", "Manager", "Head"],
    "disqualify_requirements": ["security clearance", "active clearance"],
    # Scorer agent fields
    "work_environment": "startup",
    "career_stage": "exploring",
    "career_level": "Student/New Grad",
    # Application assistant fields
    "user_name": "",
    "contact_info": "",
    "resume_tailoring_instructions": "Keep the style consistent with my resume. Do not rewrite every bullet, only optimize where necessary. Preserve all key metrics.",
    "cover_letter_instructions": "Do not use em-dashes. Keep it genuine and concise. Do not use phrases like I am excited to apply. Reference specific details about the company.",
    "short_answer_instructions": "Be specific and draw from real experience. Stay under the word limit. Do not sound like AI.",
    "career_goals": "",
}

# Hari's resume summary injected into scorer prompt
RESUME_SUMMARY = """
Hari Potharaju — UNC Chapel Hill, B.S. Data Science & Statistics (May 2026), GPA 3.63
Skills: Python, R, SQL, Java, Bash; scikit-learn, PyTorch, Pandas, Tableau, Power BI;
       Kubernetes, PostgreSQL, Redis, Kafka, RESTful APIs, ArcGIS
Experience:
- SAS Institute (2025): Technical Intern — automated fraud detection env config, 98% time reduction; Bash + REST API orchestration
- Blue Eyes Soft (2024): Data Science Intern — ARIMA/SARIMA forecasting on 100K+ rows NOAA data, >90% accuracy
- Daily Tar Heel (2022–present): Data Editor — led 23-person team, 30+ dashboards, Tableau + Python
Projects: EEG neural digital twins (AMP Lab), cytokine demographic analysis, Spotify recommender system, LinkedIn job market predictor (96% accuracy)
Leadership: Founded UNC's first female tech sorority (Alpha Omega Epsilon), 60 members
Certs: AWS Cloud Practitioner, AutoCAD, Excel
"""
