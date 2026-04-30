from supabase import create_client, Client
from config import SUPABASE_URL, SUPABASE_ANON_KEY

_client: Client | None = None


def get_db() -> Client:
    global _client
    if _client is None:
        _client = create_client(SUPABASE_URL, SUPABASE_ANON_KEY)
    return _client


async def seed_default_preferences():
    """Insert default preferences row if none exists."""
    from config import DEFAULT_PREFERENCES
    db = get_db()
    existing = db.table("preferences").select("id").limit(1).execute()
    if not existing.data:
        db.table("preferences").insert(DEFAULT_PREFERENCES).execute()
        print("[db] Seeded default preferences.")
