import sqlite3
import json
from pathlib import Path

DB_PATH = Path(__file__).parent / "caps.sqlite"

def get_conn():
    return sqlite3.connect(DB_PATH)

def init_db():
    with get_conn() as conn:
        conn.execute("CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, data TEXT)")
        conn.execute("CREATE TABLE IF NOT EXISTS cctv_nodes (id TEXT PRIMARY KEY, data TEXT)")
        conn.execute("CREATE TABLE IF NOT EXISTS authorities (id TEXT PRIMARY KEY, data TEXT)")
        conn.execute("CREATE TABLE IF NOT EXISTS test_authorities (id TEXT PRIMARY KEY, data TEXT)")
        conn.execute("CREATE TABLE IF NOT EXISTS incidents (id TEXT PRIMARY KEY, timestamp TEXT, data TEXT)")
        conn.execute("CREATE TABLE IF NOT EXISTS alerts (id TEXT PRIMARY KEY, data TEXT)")
        # Clear previous test authorities on startup as requested
        conn.execute("DELETE FROM test_authorities")

def save_user(email: str, data: dict):
    with get_conn() as conn:
        conn.execute("INSERT OR REPLACE INTO users (id, data) VALUES (?, ?)", (email, json.dumps(data)))

def save_node(node_id: str, data: dict):
    with get_conn() as conn:
        conn.execute("INSERT OR REPLACE INTO cctv_nodes (id, data) VALUES (?, ?)", (node_id, json.dumps(data)))

def save_authority(auth_id: str, data: dict, is_test: bool = False):
    table = "test_authorities" if is_test else "authorities"
    with get_conn() as conn:
        conn.execute(f"INSERT OR REPLACE INTO {table} (id, data) VALUES (?, ?)", (auth_id, json.dumps(data)))

def save_incident(incident_id: str, data: dict):
    with get_conn() as conn:
        timestamp = data.get("timestamp", "")
        conn.execute("INSERT OR REPLACE INTO incidents (id, timestamp, data) VALUES (?, ?, ?)", (incident_id, timestamp, json.dumps(data)))

def save_alert(alert_id: str, data: dict):
    with get_conn() as conn:
        conn.execute("INSERT OR REPLACE INTO alerts (id, data) VALUES (?, ?)", (alert_id, json.dumps(data)))

def load_all():
    users, nodes, auths, test_auths, incs, alerts = {}, {}, {}, {}, [], {}
    with get_conn() as conn:
        for row in conn.execute("SELECT id, data FROM users"):
            users[row[0]] = json.loads(row[1])
            
        for row in conn.execute("SELECT id, data FROM cctv_nodes"):
            nodes[row[0]] = json.loads(row[1])
            
        for row in conn.execute("SELECT id, data FROM authorities"):
            auths[row[0]] = json.loads(row[1])
            
        for row in conn.execute("SELECT id, data FROM test_authorities"):
            test_auths[row[0]] = json.loads(row[1])
            
        # Load incidents ordered by timestamp so history is chronological
        for row in conn.execute("SELECT data FROM incidents ORDER BY timestamp ASC"):
            incs.append(json.loads(row[0]))
            
        for row in conn.execute("SELECT id, data FROM alerts"):
            alerts[row[0]] = json.loads(row[1])
            
    return users, nodes, auths, test_auths, incs, alerts
