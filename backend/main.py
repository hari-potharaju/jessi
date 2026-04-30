from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

from config import FRONTEND_URL, GROQ_API_KEY, ANTHROPIC_API_KEY
from db import seed_default_preferences
from routers import jobs, preferences, search, feed, chat, applications


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    await seed_default_preferences()
    # API key diagnostics
    print("\n[startup] ── API KEY STATUS ──────────────────────────────────")
    print(f"[startup]   GROQ_API_KEY      : {'✓ ' + GROQ_API_KEY[:10] + '…' if GROQ_API_KEY else '✗ NOT SET'}")
    print(f"[startup]   ANTHROPIC_API_KEY : {'✓ ' + ANTHROPIC_API_KEY[:10] + '…' if ANTHROPIC_API_KEY else '✗ NOT SET'}")
    print("[startup] ────────────────────────────────────────────────────\n")
    yield
    # Shutdown


app = FastAPI(
    title="Jessi API",
    description="AI-powered job discovery backend",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_URL, "http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(jobs.router)
app.include_router(preferences.router)
app.include_router(search.router)
app.include_router(feed.router)
app.include_router(chat.router)
app.include_router(applications.router)


@app.get("/")
def root():
    return {"status": "ok", "app": "Jessi", "version": "1.0.0"}


@app.get("/health")
def health():
    return {"status": "healthy"}


@app.get("/ping")
def ping():
    """Keepalive endpoint — touches the DB so Supabase doesn't pause on the free tier."""
    from db import get_db
    db = get_db()
    db.table("preferences").select("id").limit(1).execute()
    return {"status": "pong"}
