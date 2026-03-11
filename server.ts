import express from "express";
import { createServer as createViteServer } from "vite";
import { Server } from "socket.io";
import http from "http";
import Database from "better-sqlite3";
import path from "path";
import dotenv from "dotenv";
import cors from "cors";

dotenv.config();

const dbPath = process.env.DATABASE_PATH || (require('fs').existsSync('database.sqlite') ? 'database.sqlite' : 'database.db');
const db = new Database(dbPath);

// Initialize Database Schema
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE,
    password TEXT,
    role TEXT, -- 'investor', 'sourcer', 'admin'
    name TEXT,
    profile_photo TEXT,
    bio TEXT,
    subscription_tier TEXT DEFAULT 'free', -- 'free', 'pro'
    -- Investor fields
    investment_strategies TEXT,
    preferred_locations TEXT,
    budget_range TEXT,
    experience_level TEXT,
    contact_preferences TEXT,
    -- Sourcer fields
    sourcing_areas TEXT,
    deal_types TEXT,
    years_experience INTEGER,
    contact_details TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sourcer_id INTEGER,
    postcode TEXT,
    property_type TEXT,
    estimated_market_value REAL,
    asking_price REAL,
    discount_percentage REAL,
    seller_motivation TEXT,
    timeline_to_sell TEXT,
    photos TEXT,
    notes TEXT,
    seller_contact_details TEXT,
    status TEXT DEFAULT 'pending', -- 'pending', 'approved', 'rejected'
    is_verified INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(sourcer_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS deals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sourcer_id INTEGER,
    title TEXT,
    location TEXT,
    property_type TEXT,
    purchase_price REAL,
    estimated_market_value REAL,
    estimated_rental_income REAL,
    estimated_yield REAL,
    investment_strategy TEXT,
    refurbishment_estimate REAL,
    local_demand INTEGER DEFAULT 5, -- 1-10
    photos TEXT,
    deal_summary TEXT,
    sourcer_contact_details TEXT,
    status TEXT DEFAULT 'pending',
    is_verified INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(sourcer_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS lead_purchases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    lead_id INTEGER,
    amount REAL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(lead_id) REFERENCES leads(id)
  );

  CREATE TABLE IF NOT EXISTS connections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    requester_id INTEGER,
    receiver_id INTEGER,
    status TEXT DEFAULT 'pending', -- 'pending', 'accepted', 'declined'
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(requester_id) REFERENCES users(id),
    FOREIGN KEY(receiver_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id INTEGER,
    receiver_id INTEGER,
    content TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(sender_id) REFERENCES users(id),
    FOREIGN KEY(receiver_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    message TEXT,
    type TEXT,
    is_read INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS saved_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    item_id INTEGER,
    item_type TEXT, -- 'lead', 'deal'
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS motivated_seller_leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    address TEXT,
    property_type TEXT,
    condition TEXT,
    asking_price REAL,
    reason_for_selling TEXT,
    timeline_to_sell TEXT,
    contact_details TEXT,
    status TEXT DEFAULT 'pending', -- 'pending', 'contacted', 'closed'
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS calculations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    type TEXT, -- 'yield', 'brrr', 'flip', 'r2r'
    name TEXT,
    inputs TEXT, -- JSON string
    outputs TEXT, -- JSON string
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS comparables (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    listing_id INTEGER,
    listing_type TEXT, -- 'lead' or 'deal'
    address TEXT,
    price REAL,
    distance REAL,
    date_sold TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS deal_scores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    deal_id INTEGER,
    calculated_yield REAL,
    roi REAL,
    cashflow REAL,
    discount_percentage REAL,
    deal_score INTEGER,
    risk_level TEXT, -- 'low', 'medium', 'high'
    ai_summary TEXT,
    date_calculated DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(deal_id) REFERENCES deals(id)
  );

  CREATE TABLE IF NOT EXISTS scoring_config (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    weight_discount REAL DEFAULT 0.3,
    weight_yield REAL DEFAULT 0.3,
    weight_cashflow REAL DEFAULT 0.2,
    weight_risk REAL DEFAULT 0.2,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS deal_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    location TEXT,
    min_yield REAL,
    min_discount_percentage REAL,
    property_type TEXT,
    strategy TEXT,
    min_price REAL,
    max_price REAL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS deal_views (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    deal_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(deal_id) REFERENCES deals(id)
  );

  CREATE TABLE IF NOT EXISTS saved_deals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    deal_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(deal_id) REFERENCES deals(id),
    UNIQUE(user_id, deal_id)
  );

  -- Insert default config if not exists
  INSERT OR IGNORE INTO scoring_config (id, weight_discount, weight_yield, weight_cashflow, weight_risk)
  VALUES (1, 0.3, 0.3, 0.2, 0.2);

  CREATE TABLE IF NOT EXISTS user_feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reviewer_id INTEGER,
    target_id INTEGER,
    rating INTEGER, -- 1-5
    comment TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(reviewer_id) REFERENCES users(id),
    FOREIGN KEY(target_id) REFERENCES users(id)
  );
`);

// Add missing columns if they don't exist
try { db.prepare("ALTER TABLE users ADD COLUMN reputation_score REAL DEFAULT 0").run(); } catch (e) {}
try { db.prepare("ALTER TABLE deals ADD COLUMN is_sold INTEGER DEFAULT 0").run(); } catch (e) {}
try { db.prepare("ALTER TABLE leads ADD COLUMN is_sold INTEGER DEFAULT 0").run(); } catch (e) {}
try { db.prepare("ALTER TABLE deals ADD COLUMN is_featured INTEGER DEFAULT 0").run(); } catch (e) {}
try { db.prepare("ALTER TABLE deals ADD COLUMN featured_expiry DATETIME").run(); } catch (e) {}
try { db.prepare("ALTER TABLE leads ADD COLUMN is_featured INTEGER DEFAULT 0").run(); } catch (e) {}
try { db.prepare("ALTER TABLE leads ADD COLUMN featured_expiry DATETIME").run(); } catch (e) {}

db.exec(`
  CREATE TABLE IF NOT EXISTS featured_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    listing_id INTEGER,
    listing_type TEXT, -- 'lead', 'deal'
    amount REAL,
    duration_days INTEGER,
    status TEXT DEFAULT 'completed',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

function updateUserReputation(userId: number) {
  const user = db.prepare("SELECT role FROM users WHERE id = ?").get(userId);
  if (!user) return;

  const dealsSubmitted = db.prepare("SELECT COUNT(*) as count FROM deals WHERE sourcer_id = ? AND status = 'approved'").get(userId).count;
  const leadsSubmitted = db.prepare("SELECT COUNT(*) as count FROM leads WHERE sourcer_id = ? AND status = 'approved'").get(userId).count;
  const dealsSold = db.prepare("SELECT COUNT(*) as count FROM deals WHERE sourcer_id = ? AND is_sold = 1").get(userId).count;
  const leadsSold = db.prepare("SELECT COUNT(*) as count FROM leads WHERE sourcer_id = ? AND is_sold = 1").get(userId).count;
  
  const feedback = db.prepare("SELECT AVG(rating) as avg, COUNT(*) as count FROM user_feedback WHERE target_id = ?").get(userId);
  const avgRating = feedback.avg || 0;
  const feedbackCount = feedback.count || 0;

  // Reputation formula:
  // Base: (Deals + Leads) * 5
  // Success: (Sold Deals + Sold Leads) * 20
  // Feedback: Avg Rating * Feedback Count * 2 (weighted by volume)
  let score = ((dealsSubmitted + leadsSubmitted) * 5) + ((dealsSold + leadsSold) * 20) + (avgRating * feedbackCount * 2);
  
  db.prepare("UPDATE users SET reputation_score = ? WHERE id = ?").run(Math.round(score), userId);
}

try {
  db.prepare("ALTER TABLE deals ADD COLUMN local_demand INTEGER DEFAULT 5").run();
} catch (e) {}

try {
  db.prepare("ALTER TABLE messages ADD COLUMN is_read INTEGER DEFAULT 0").run();
} catch (e) {}

try {
  db.prepare("ALTER TABLE users ADD COLUMN investor_type TEXT").run();
} catch (e) {}

console.log("Starting server script...");

async function startServer() {
  console.log("Initializing startServer...");
  const app = express();
  const server = http.createServer(app);
  
  // Simplified CORS for development
  app.use(cors({
    origin: true,
    credentials: true
  }));

  // Migrations
  try {
    db.prepare("ALTER TABLE deals ADD COLUMN is_featured INTEGER DEFAULT 0").run();
  } catch (e) {}
  try {
    db.prepare("ALTER TABLE deals ADD COLUMN featured_until DATETIME").run();
  } catch (e) {}
  try {
    db.prepare("ALTER TABLE leads ADD COLUMN is_featured INTEGER DEFAULT 0").run();
  } catch (e) {}
  try {
    db.prepare("ALTER TABLE leads ADD COLUMN featured_until DATETIME").run();
  } catch (e) {}
  try {
    db.prepare("ALTER TABLE users ADD COLUMN credits INTEGER DEFAULT 0").run();
  } catch (e) {}
  try {
    db.prepare("ALTER TABLE users ADD COLUMN is_verified_investor INTEGER DEFAULT 0").run();
  } catch (e) {}
  try {
    db.prepare("ALTER TABLE motivated_seller_leads ADD COLUMN is_featured INTEGER DEFAULT 0").run();
  } catch (e) {}
  try {
    db.prepare("ALTER TABLE motivated_seller_leads ADD COLUMN featured_until DATETIME").run();
  } catch (e) {}

  db.exec(`
    CREATE TABLE IF NOT EXISTS verification_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      full_name TEXT,
      company_name TEXT,
      experience_level TEXT,
      status TEXT DEFAULT 'pending', -- 'pending', 'approved', 'rejected'
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id)
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS motivated_seller_unlocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      lead_id INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id),
      FOREIGN KEY(lead_id) REFERENCES motivated_seller_leads(id),
      UNIQUE(user_id, lead_id)
    );
  `);

  // Seed Demo User
  const demoUser = db.prepare("SELECT id FROM users WHERE email = ?").get("demo@suredeal.com");
  if (!demoUser) {
    db.prepare(`
      INSERT INTO users (email, password, role, name, subscription_tier, is_verified_investor)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run("demo@suredeal.com", "demo123", "admin", "Demo Admin", "pro", 1);
    console.log("Demo user created: demo@suredeal.com / demo123");
  }

  const io = new Server(server, {
    cors: {
      origin: true,
      credentials: true
    }
  });
  const PORT = 3000;

  app.use(express.json());

  io.on("connection", (socket) => {
    socket.on("join", (userId) => {
      socket.join(`user_${userId}`);
    });
  });

  const checkAlerts = (deal: any) => {
    const alerts = db.prepare(`
      SELECT * FROM deal_alerts 
      WHERE (location IS NULL OR location = '' OR location = ?)
      AND (strategy IS NULL OR strategy = '' OR strategy = ?)
      AND (min_yield IS NULL OR ? >= min_yield)
      AND (min_price IS NULL OR ? >= min_price)
      AND (max_price IS NULL OR ? <= max_price)
    `).all(deal.location, deal.investment_strategy, deal.estimated_yield, deal.purchase_price, deal.purchase_price);

    alerts.forEach((alert: any) => {
      const message = `New deal match: ${deal.title} in ${deal.location} with ${deal.estimated_yield}% yield.`;
      db.prepare("INSERT INTO notifications (user_id, message, type) VALUES (?, ?, ?)").run(alert.user_id, message, 'deal_alert');
      
      console.log(`[MOCK EMAIL] To user ${alert.user_id}: ${message}`);
      io.to(`user_${alert.user_id}`).emit('notification', { message, type: 'deal_alert' });
    });
  };

  // Auth Middleware (Mock for now, real implementation would use JWT)
  const authenticate = (req: any, res: any, next: any) => {
    const userId = req.headers['x-user-id'];
    if (!userId) return res.status(401).json({ error: "Unauthorized" });
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
    if (!user) return res.status(401).json({ error: "User not found" });
    req.user = user;
    next();
  };

  // --- API Routes ---

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // Calculations
  app.get("/api/calculations", authenticate, (req: any, res) => {
    const calcs = db.prepare("SELECT * FROM calculations WHERE user_id = ? ORDER BY created_at DESC").all(req.user.id);
    res.json(calcs);
  });

  app.post("/api/calculations", authenticate, (req: any, res) => {
    const { type, name, inputs, outputs } = req.body;
    const result = db.prepare("INSERT INTO calculations (user_id, type, name, inputs, outputs) VALUES (?, ?, ?, ?, ?)").run(
      req.user.id, type, name, JSON.stringify(inputs), JSON.stringify(outputs)
    );
    res.json({ id: result.lastInsertRowid });
  });

  app.delete("/api/calculations/:id", authenticate, (req: any, res) => {
    db.prepare("DELETE FROM calculations WHERE id = ? AND user_id = ?").run(req.params.id, req.user.id);
    res.json({ success: true });
  });

  // Auth
  app.post("/api/auth/register", (req, res) => {
    const { email, password, role, name } = req.body;
    try {
      const result = db.prepare("INSERT INTO users (email, password, role, name) VALUES (?, ?, ?, ?)").run(email, password, role, name);
      res.json({ id: result.lastInsertRowid });
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post("/api/auth/login", (req, res) => {
    const { email, password } = req.body;
    const user = db.prepare("SELECT * FROM users WHERE email = ? AND password = ?").get(email, password);
    if (user) {
      res.json(user);
    } else {
      res.status(401).json({ error: "Invalid credentials" });
    }
  });

  app.get("/api/me", authenticate, (req: any, res) => {
    res.json(req.user);
  });

  app.post("/api/subscription/upgrade", authenticate, (req: any, res) => {
    db.prepare("UPDATE users SET subscription_tier = 'pro' WHERE id = ?").run(req.user.id);
    const updatedUser = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
    res.json(updatedUser);
  });

  app.post("/api/subscription/cancel", authenticate, (req: any, res) => {
    db.prepare("UPDATE users SET subscription_tier = 'free' WHERE id = ?").run(req.user.id);
    const updatedUser = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
    res.json(updatedUser);
  });

  app.get("/api/profile/:id", authenticate, (req: any, res) => {
    const user = db.prepare(`
      SELECT id, name, email, role, profile_photo, bio, investment_strategies, preferred_locations, 
             investor_type, sourcing_areas, years_experience, created_at, reputation_score
      FROM users WHERE id = ?
    `).get(req.params.id);
    
    if (!user) return res.status(404).json({ error: "User not found" });
    
    // Also get their active deals if they are a sourcer
    const deals = db.prepare("SELECT * FROM deals WHERE sourcer_id = ? AND status = 'approved'").all(req.params.id);
    
    res.json({ ...user, deals });
  });

  app.patch("/api/profile", authenticate, (req: any, res) => {
    const fields = Object.keys(req.body).filter(f => f !== 'id' && f !== 'email');
    if (fields.length === 0) return res.json(req.user);
    
    const setClause = fields.map(f => `${f} = ?`).join(", ");
    const values = fields.map(f => typeof req.body[f] === 'object' ? JSON.stringify(req.body[f]) : req.body[f]);
    
    db.prepare(`UPDATE users SET ${setClause} WHERE id = ?`).run(...values, req.user.id);
    const updatedUser = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
    res.json(updatedUser);
  });

  // Leads
  app.get("/api/leads", (req, res) => {
    const leads = db.prepare(`
      SELECT l.*, u.name as sourcer_name, u.profile_photo as sourcer_photo, u.reputation_score as sourcer_reputation
      FROM leads l
      JOIN users u ON l.sourcer_id = u.id
      WHERE l.status = 'approved'
      ORDER BY l.is_featured DESC, l.created_at DESC
    `).all();
    res.json(leads);
  });

  app.post("/api/leads", authenticate, (req: any, res) => {
    const { postcode, propertyType, estimatedMarketValue, askingPrice, discountPercentage, sellerMotivation, timelineToSell, photos, notes, sellerContactDetails } = req.body;
    const result = db.prepare(`
      INSERT INTO leads (sourcer_id, postcode, property_type, estimated_market_value, asking_price, discount_percentage, seller_motivation, timeline_to_sell, photos, notes, seller_contact_details)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(req.user.id, postcode, propertyType, estimatedMarketValue, askingPrice, discountPercentage, sellerMotivation, timelineToSell, JSON.stringify(photos), notes, sellerContactDetails);
    res.json({ id: result.lastInsertRowid });
  });

  app.get("/api/leads/:id", authenticate, (req: any, res) => {
    const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(req.params.id);
    if (!lead) return res.status(404).json({ error: "Lead not found" });

    // Check if user has purchased this lead or is the owner
    const purchase = db.prepare("SELECT * FROM lead_purchases WHERE user_id = ? AND lead_id = ?").get(req.user.id, req.params.id);
    const isOwner = lead.sourcer_id === req.user.id;
    const isAdmin = req.user.role === 'admin';

    if (!purchase && !isOwner && !isAdmin) {
      delete lead.seller_contact_details;
    }

    res.json(lead);
  });

  // Deals
  app.get("/api/deals", (req, res) => {
    const deals = db.prepare(`
      SELECT d.*, u.name as sourcer_name, u.profile_photo as sourcer_photo, u.reputation_score as sourcer_reputation
      FROM deals d
      JOIN users u ON d.sourcer_id = u.id
      WHERE d.status = 'approved'
      ORDER BY d.is_featured DESC, d.created_at DESC
    `).all();
    res.json(deals);
  });

  app.post("/api/deals", authenticate, (req: any, res) => {
    const { title, location, propertyType, purchasePrice, estimatedMarketValue, estimatedRentalIncome, estimatedYield, investmentStrategy, refurbishmentEstimate, localDemand, photos, dealSummary, sourcerContactDetails } = req.body;
    const result = db.prepare(`
      INSERT INTO deals (sourcer_id, title, location, property_type, purchase_price, estimated_market_value, estimated_rental_income, estimated_yield, investment_strategy, refurbishment_estimate, local_demand, photos, deal_summary, sourcer_contact_details, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved')
    `).run(req.user.id, title, location, propertyType, purchasePrice, estimatedMarketValue, estimatedRentalIncome, estimatedYield, investmentStrategy, refurbishmentEstimate || 0, localDemand || 5, JSON.stringify(photos), dealSummary, sourcerContactDetails);
    
    const dealId = result.lastInsertRowid;
    const deal = { id: dealId, title, location, purchase_price: purchasePrice, estimated_yield: estimatedYield, investment_strategy: investmentStrategy };
    checkAlerts(deal);
    
    res.json({ id: dealId });
  });

  app.get("/api/deals/saved", authenticate, (req: any, res) => {
    const deals = db.prepare(`
      SELECT d.*, ds.deal_score, ds.ai_summary, ds.risk_level
      FROM deals d
      JOIN saved_deals s ON d.id = s.deal_id
      LEFT JOIN deal_scores ds ON d.id = ds.deal_id
      WHERE s.user_id = ?
      ORDER BY s.created_at DESC
    `).all(req.user.id);
    res.json(deals);
  });

  app.post("/api/deals/:id/view", authenticate, (req: any, res) => {
    db.prepare("INSERT INTO deal_views (user_id, deal_id) VALUES (?, ?)").run(req.user.id, req.params.id);
    res.json({ success: true });
  });

  app.get("/api/deals/viewed-count", authenticate, (req: any, res) => {
    const result = db.prepare("SELECT COUNT(DISTINCT deal_id) as count FROM deal_views WHERE user_id = ?").get(req.user.id);
    res.json({ count: result.count || 0 });
  });

  app.get("/api/deal-alerts", authenticate, (req: any, res) => {
    const alerts = db.prepare("SELECT * FROM deal_alerts WHERE user_id = ? ORDER BY created_at DESC").all(req.user.id);
    res.json(alerts);
  });

  app.post("/api/deal-alerts", authenticate, (req: any, res) => {
    const { location, min_yield, min_discount_percentage, property_type, strategy, min_price, max_price } = req.body;
    db.prepare(`
      INSERT INTO deal_alerts (user_id, location, min_yield, min_discount_percentage, property_type, strategy, min_price, max_price)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(req.user.id, location, min_yield, min_discount_percentage, property_type, strategy, min_price, max_price);
    res.json({ success: true });
  });

  app.delete("/api/deal-alerts/:id", authenticate, (req: any, res) => {
    db.prepare("DELETE FROM deal_alerts WHERE id = ? AND user_id = ?").run(req.params.id, req.user.id);
    res.json({ success: true });
  });

  app.get("/api/messages/recent", authenticate, (req: any, res) => {
    const messages = db.prepare(`
      SELECT m.*, u.name as sender_name, u.profile_photo as sender_photo
      FROM messages m
      JOIN users u ON m.sender_id = u.id
      WHERE m.receiver_id = ?
      ORDER BY m.created_at DESC
      LIMIT 5
    `).all(req.user.id);
    res.json(messages);
  });

  app.post("/api/deals/:id/save", authenticate, (req: any, res) => {
    try {
      db.prepare("INSERT INTO saved_deals (user_id, deal_id) VALUES (?, ?)").run(req.user.id, req.params.id);
      res.json({ success: true });
    } catch (e) {
      // Already saved
      res.json({ success: true });
    }
  });

  app.delete("/api/deals/:id/save", authenticate, (req: any, res) => {
    db.prepare("DELETE FROM saved_deals WHERE user_id = ? AND deal_id = ?").run(req.user.id, req.params.id);
    res.json({ success: true });
  });

  // Deal Alerts
  app.get("/api/alerts", authenticate, (req: any, res) => {
    if (req.user.subscription_tier !== 'pro' && req.user.role !== 'admin') {
      return res.status(403).json({ error: "Sure Deal PRO subscription required for Deal Alerts" });
    }
    const alerts = db.prepare("SELECT * FROM deal_alerts WHERE user_id = ?").all(req.user.id);
    res.json(alerts);
  });

  app.post("/api/alerts", authenticate, (req: any, res) => {
    if (req.user.subscription_tier !== 'pro' && req.user.role !== 'admin') {
      return res.status(403).json({ error: "Sure Deal PRO subscription required for Deal Alerts" });
    }
    const { location, min_yield, strategy, min_price, max_price } = req.body;
    const result = db.prepare(`
      INSERT INTO deal_alerts (user_id, location, min_yield, strategy, min_price, max_price)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(req.user.id, location, min_yield, strategy, min_price, max_price);
    res.json({ id: result.lastInsertRowid });
  });

  app.delete("/api/alerts/:id", authenticate, (req: any, res) => {
    db.prepare("DELETE FROM deal_alerts WHERE id = ? AND user_id = ?").run(req.params.id, req.user.id);
    res.json({ success: true });
  });

  // Notifications
  app.get("/api/notifications", authenticate, (req: any, res) => {
    const notifications = db.prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC").all(req.user.id);
    res.json(notifications);
  });

  app.patch("/api/notifications/:id/read", authenticate, (req: any, res) => {
    db.prepare("UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?").run(req.params.id, req.user.id);
    res.json({ success: true });
  });

  // Networking
  app.get("/api/profiles", (req, res) => {
    const profiles = db.prepare("SELECT id, name, role, profile_photo, bio, sourcing_areas, deal_types, investment_strategies, reputation_score FROM users WHERE role != 'admin'").all();
    res.json(profiles);
  });

  app.post("/api/connections", authenticate, (req: any, res) => {
    const { receiverId } = req.body;
    const result = db.prepare("INSERT INTO connections (requester_id, receiver_id) VALUES (?, ?)").run(req.user.id, receiverId);
    res.json({ id: result.lastInsertRowid });
  });

  app.get("/api/connections", authenticate, (req: any, res) => {
    const connections = db.prepare(`
      SELECT c.*, u.name, u.profile_photo, u.role
      FROM connections c
      JOIN users u ON (u.id = c.requester_id OR u.id = c.receiver_id)
      WHERE (c.requester_id = ? OR c.receiver_id = ?) AND u.id != ?
    `).all(req.user.id, req.user.id, req.user.id);
    res.json(connections);
  });

  app.patch("/api/connections/:id", authenticate, (req: any, res) => {
    const { status } = req.body;
    db.prepare("UPDATE connections SET status = ? WHERE id = ? AND receiver_id = ?").run(status, req.params.id, req.user.id);
    res.json({ success: true });
  });

  // Messaging
  // Admin
  app.get("/api/admin/stats", authenticate, (req: any, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });
    const stats = {
      totalUsers: db.prepare("SELECT COUNT(*) as count FROM users").get().count,
      totalDeals: db.prepare("SELECT COUNT(*) as count FROM deals").get().count,
      totalLeads: db.prepare("SELECT COUNT(*) as count FROM leads").get().count,
      pendingDeals: db.prepare("SELECT COUNT(*) as count FROM deals WHERE status = 'pending'").get().count,
      pendingLeads: db.prepare("SELECT COUNT(*) as count FROM leads WHERE status = 'pending'").get().count,
    };
    res.json(stats);
  });

  app.patch("/api/admin/listings/:type/:id/feature", authenticate, (req: any, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });
    const { type, id } = req.params;
    const { is_featured } = req.body;
    let table = 'deals';
    if (type === 'lead') table = 'leads';
    else if (type === 'motivated') table = 'motivated_seller_leads';
    
    db.prepare(`UPDATE ${table} SET is_featured = ? WHERE id = ?`).run(is_featured ? 1 : 0, id);
    res.json({ success: true });
  });

  app.post("/api/listings/:type/:id/feature", authenticate, (req: any, res) => {
    const { type, id } = req.params;
    const { days, amount } = req.body;
    const table = type === 'deal' ? 'deals' : 'leads';
    
    const listing = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
    if (!listing) return res.status(404).json({ error: "Listing not found" });
    
    // In a real app, we'd verify the payment 'amount' here.
    // For now, we'll just assume the payment was successful or use credits if preferred.
    // The frontend sends 'amount', so we'll just log it.
    
    const featuredUntil = new Date();
    featuredUntil.setDate(featuredUntil.getDate() + days);

    db.prepare(`UPDATE ${table} SET is_featured = 1, featured_until = ? WHERE id = ?`).run(featuredUntil.toISOString(), id);
    
    res.json({ success: true, featuredUntil: featuredUntil.toISOString() });
  });

  app.get("/api/messages/conversations", authenticate, (req: any, res) => {
    const conversations = db.prepare(`
      SELECT 
        u.id, u.name, u.profile_photo, u.role,
        m.content as last_message,
        m.created_at as last_message_at,
        (SELECT COUNT(*) FROM messages WHERE sender_id = u.id AND receiver_id = ? AND is_read = 0) as unread_count
      FROM users u
      JOIN (
        SELECT 
          CASE WHEN sender_id = ? THEN receiver_id ELSE sender_id END as contact_id,
          MAX(created_at) as max_date
        FROM messages
        WHERE sender_id = ? OR receiver_id = ?
        GROUP BY contact_id
      ) last_msg ON u.id = last_msg.contact_id
      JOIN messages m ON (
        (m.sender_id = ? AND m.receiver_id = u.id) OR (m.sender_id = u.id AND m.receiver_id = ?)
      ) AND m.created_at = last_msg.max_date
      ORDER BY last_msg.max_date DESC
    `).all(req.user.id, req.user.id, req.user.id, req.user.id, req.user.id, req.user.id);
    res.json(conversations);
  });

  app.get("/api/messages/:userId", authenticate, (req: any, res) => {
    const messages = db.prepare(`
      SELECT * FROM messages 
      WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
      ORDER BY created_at ASC
    `).all(req.user.id, req.params.userId, req.params.userId, req.user.id);
    res.json(messages);
  });

  app.patch("/api/messages/:userId/read", authenticate, (req: any, res) => {
    db.prepare("UPDATE messages SET is_read = 1 WHERE sender_id = ? AND receiver_id = ?").run(req.params.userId, req.user.id);
    res.json({ success: true });
  });

  app.post("/api/messages", authenticate, (req: any, res) => {
    const { receiverId, content } = req.body;
    
    // Check if user is trying to message a sourcer and if they are PRO
    const receiver = db.prepare("SELECT role FROM users WHERE id = ?").get(receiverId);
    if (receiver?.role === 'sourcer' && req.user.subscription_tier !== 'pro' && req.user.role !== 'admin') {
      return res.status(403).json({ error: "Sure Deal PRO subscription required to message deal sourcers" });
    }

    const result = db.prepare("INSERT INTO messages (sender_id, receiver_id, content) VALUES (?, ?, ?)").run(req.user.id, receiverId, content);
    const message = db.prepare("SELECT * FROM messages WHERE id = ?").get(result.lastInsertRowid);
    
    // Notify receiver via socket if connected
    io.to(`user_${receiverId}`).emit("new_message", message);
    
    res.json(message);
  });

  // Payments (Mock Stripe)
  app.post("/api/payments/unlock-lead", authenticate, (req: any, res) => {
    const { leadId } = req.body;
    // In a real app, verify payment with Stripe first
    db.prepare("INSERT INTO lead_purchases (user_id, lead_id, amount) VALUES (?, ?, ?)").run(req.user.id, leadId, 25.0);
    res.json({ success: true });
  });

  // Admin
  app.post("/api/admin/import-deals", authenticate, (req: any, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });
    const deals = req.body;
    if (!Array.isArray(deals)) return res.status(400).json({ error: "Invalid data format" });

    const insert = db.prepare(`
      INSERT INTO deals (
        sourcer_id, title, location, property_type, purchase_price, 
        estimated_market_value, estimated_rental_income, estimated_yield, 
        investment_strategy, refurbishment_estimate, deal_summary, 
        sourcer_contact_details, status, is_verified
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', 1)
    `);

    const transaction = db.transaction((data) => {
      for (const deal of data) {
        const yield_val = (deal.estimated_rental_income * 12 / deal.purchase_price) * 100;
        const result = insert.run(
          req.user.id,
          deal.title || deal.address,
          deal.location || deal.postcode,
          deal.property_type,
          deal.purchase_price || deal.asking_price,
          deal.estimated_market_value,
          deal.estimated_rental_income,
          yield_val.toFixed(2),
          deal.investment_strategy || 'BTL',
          deal.refurbishment_estimate || 0,
          deal.deal_summary || 'Bulk imported deal',
          deal.sourcer_contact_details || req.user.email
        );
        
        const dealId = result.lastInsertRowid as number;
        analyzeDeal(dealId);
        processDealAlerts(dealId);
      }
    });

    try {
      transaction(deals);
      res.json({ success: true, count: deals.length });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/admin/pending", authenticate, (req: any, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });
    const leads = db.prepare("SELECT * FROM leads WHERE status = 'pending'").all();
    const deals = db.prepare("SELECT * FROM deals WHERE status = 'pending'").all();
    res.json({ leads, deals });
  });

  app.patch("/api/admin/approve/:type/:id", authenticate, (req: any, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });
    const table = req.params.type === 'lead' ? 'leads' : 'deals';
    db.prepare(`UPDATE ${table} SET status = 'approved' WHERE id = ?`).run(req.params.id);
    
    // Get the sourcer_id to update reputation
    const item = db.prepare(`SELECT sourcer_id FROM ${table} WHERE id = ?`).get(req.params.id);
    if (item) {
      updateUserReputation(item.sourcer_id);
    }

    // Auto-analyze deal on approval
    if (req.params.type === 'deal') {
      const dealId = parseInt(req.params.id);
      analyzeDeal(dealId);
      processDealAlerts(dealId);
    }
    
    res.json({ success: true });
  });

  app.post("/api/users/:id/feedback", authenticate, (req: any, res) => {
    const { rating, comment } = req.body;
    const targetId = parseInt(req.params.id);
    
    if (req.user.id === targetId) {
      return res.status(400).json({ error: "You cannot leave feedback for yourself" });
    }

    db.prepare("INSERT INTO user_feedback (reviewer_id, target_id, rating, comment) VALUES (?, ?, ?, ?)")
      .run(req.user.id, targetId, rating, comment);
    
    updateUserReputation(targetId);
    res.json({ success: true });
  });

  app.get("/api/users/:id/feedback", (req, res) => {
    const feedback = db.prepare(`
      SELECT f.*, u.name as reviewer_name, u.profile_photo as reviewer_photo 
      FROM user_feedback f
      JOIN users u ON f.reviewer_id = u.id
      WHERE f.target_id = ?
      ORDER BY f.created_at DESC
    `).all(req.params.id);
    res.json(feedback);
  });

  // Comparables & Valuation
  app.get("/api/listings/:type/:id/comparables", (req, res) => {
    const comparables = db.prepare("SELECT * FROM comparables WHERE listing_id = ? AND listing_type = ? ORDER BY created_at DESC")
      .all(req.params.id, req.params.type);
    res.json(comparables);
  });

  app.post("/api/listings/:type/:id/comparables", authenticate, (req: any, res) => {
    const { address, price, distance, date_sold } = req.body;
    const listingId = parseInt(req.params.id);
    const listingType = req.params.type;

    db.prepare("INSERT INTO comparables (listing_id, listing_type, address, price, distance, date_sold) VALUES (?, ?, ?, ?, ?, ?)")
      .run(listingId, listingType, address, price, distance, date_sold);

    updateMarketValueFromComparables(listingId, listingType);
    res.json({ success: true });
  });

  app.delete("/api/comparables/:id", authenticate, (req: any, res) => {
    const comp = db.prepare("SELECT listing_id, listing_type FROM comparables WHERE id = ?").get(req.params.id);
    if (!comp) return res.status(404).json({ error: "Comparable not found" });

    db.prepare("DELETE FROM comparables WHERE id = ?").run(req.params.id);
    updateMarketValueFromComparables(comp.listing_id, comp.listing_type);
    res.json({ success: true });
  });

  function updateMarketValueFromComparables(listingId: number, listingType: string) {
    const comparables = db.prepare("SELECT price FROM comparables WHERE listing_id = ? AND listing_type = ?").all(listingId, listingType);
    if (comparables.length > 0) {
      const avgPrice = comparables.reduce((sum: number, c: any) => sum + c.price, 0) / comparables.length;
      const table = listingType === 'lead' ? 'leads' : 'deals';
      
      if (listingType === 'lead') {
        const lead = db.prepare("SELECT asking_price FROM leads WHERE id = ?").get(listingId);
        if (lead) {
          const discount = ((avgPrice - lead.asking_price) / avgPrice) * 100;
          db.prepare("UPDATE leads SET estimated_market_value = ?, discount_percentage = ? WHERE id = ?").run(avgPrice, discount, listingId);
        }
      } else {
        db.prepare("UPDATE deals SET estimated_market_value = ? WHERE id = ?").run(avgPrice, listingId);
      }
    }
  }

  app.patch("/api/deals/:id/sold", authenticate, (req: any, res) => {
    const deal = db.prepare("SELECT sourcer_id FROM deals WHERE id = ?").get(req.params.id);
    if (!deal) return res.status(404).json({ error: "Deal not found" });
    
    if (deal.sourcer_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: "Forbidden" });
    }

    db.prepare("UPDATE deals SET is_sold = 1 WHERE id = ?").run(req.params.id);
    updateUserReputation(deal.sourcer_id);
    res.json({ success: true });
  });

  app.patch("/api/leads/:id/sold", authenticate, (req: any, res) => {
    const lead = db.prepare("SELECT sourcer_id FROM leads WHERE id = ?").get(req.params.id);
    if (!lead) return res.status(404).json({ error: "Lead not found" });
    
    if (lead.sourcer_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: "Forbidden" });
    }

    db.prepare("UPDATE leads SET is_sold = 1 WHERE id = ?").run(req.params.id);
    updateUserReputation(lead.sourcer_id);
    res.json({ success: true });
  });

  app.patch("/api/admin/reject/:type/:id", authenticate, (req: any, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });
    const table = req.params.type === 'lead' ? 'leads' : 'deals';
    db.prepare(`UPDATE ${table} SET status = 'rejected' WHERE id = ?`).run(req.params.id);
    res.json({ success: true });
  });

  app.patch("/api/admin/verify/:type/:id", authenticate, (req: any, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });
    const { isVerified } = req.body;
    const table = req.params.type === 'lead' ? 'leads' : 'deals';
    db.prepare(`UPDATE ${table} SET is_verified = ? WHERE id = ?`).run(isVerified ? 1 : 0, req.params.id);
    res.json({ success: true });
  });

  app.get("/api/admin/users", authenticate, (req: any, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });
    const users = db.prepare("SELECT id, email, role, name, created_at FROM users").all();
    res.json(users);
  });

  app.get("/api/admin/stats", authenticate, (req: any, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });
    const userCount = db.prepare("SELECT COUNT(*) as count FROM users").get().count;
    const dealCount = db.prepare("SELECT COUNT(*) as count FROM deals WHERE status = 'approved'").get().count;
    const leadCount = db.prepare("SELECT COUNT(*) as count FROM leads WHERE status = 'approved'").get().count;
    const msCount = db.prepare("SELECT COUNT(*) as count FROM motivated_seller_leads").get().count;
    const totalRevenue = db.prepare("SELECT SUM(amount) as total FROM lead_purchases").get().total || 0;
    
    res.json({
      users: userCount,
      deals: dealCount,
      leads: leadCount,
      motivatedSellers: msCount,
      revenue: totalRevenue
    });
  });

  app.get("/api/admin/listings", authenticate, (req: any, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });
    const leads = db.prepare("SELECT * FROM leads ORDER BY created_at DESC").all();
    const deals = db.prepare("SELECT * FROM deals ORDER BY created_at DESC").all();
    res.json({ leads, deals });
  });

  app.delete("/api/admin/listings/:type/:id", authenticate, (req: any, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });
    const table = req.params.type === 'lead' ? 'leads' : 'deals';
    db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(req.params.id);
    res.json({ success: true });
  });

  app.patch("/api/admin/motivated-sellers/:id/status", authenticate, (req: any, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });
    const { status } = req.body;
    db.prepare("UPDATE motivated_seller_leads SET status = ? WHERE id = ?").run(status, req.params.id);
    res.json({ success: true });
  });

  // AI Deal Analyser
  app.get("/api/deals/:id/score", (req, res) => {
    const score = db.prepare("SELECT * FROM deal_scores WHERE deal_id = ? ORDER BY date_calculated DESC LIMIT 1").get(req.params.id);
    res.json(score || null);
  });

  app.post("/api/deals/:id/analyze", authenticate, (req: any, res) => {
    if (req.user.subscription_tier !== 'pro' && req.user.role !== 'admin') {
      return res.status(403).json({ error: "Sure Deal PRO subscription required for AI Analysis" });
    }
    const score = analyzeDeal(parseInt(req.params.id));
    res.json(score);
  });

  app.get("/api/admin/scoring-config", authenticate, (req: any, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });
    const config = db.prepare("SELECT * FROM scoring_config WHERE id = 1").get();
    res.json(config);
  });

  app.post("/api/motivated-sellers", (req, res) => {
    const { address, propertyType, condition, askingPrice, reasonForSelling, timelineToSell, contactDetails } = req.body;
    try {
      const result = db.prepare(`
        INSERT INTO motivated_seller_leads (address, property_type, condition, asking_price, reason_for_selling, timeline_to_sell, contact_details)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(address, propertyType, condition, askingPrice, reasonForSelling, timelineToSell, contactDetails);
      res.json({ id: result.lastInsertRowid });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/motivated-sellers", authenticate, (req: any, res) => {
    if (req.user.subscription_tier !== 'pro' && req.user.role !== 'admin') {
      return res.status(403).json({ error: "Sure Deal PRO subscription required to view motivated seller leads" });
    }
    
    const leads = db.prepare(`
      SELECT m.*, 
             CASE WHEN u.id IS NOT NULL OR ? = 'admin' THEN 1 ELSE 0 END as is_unlocked
      FROM motivated_seller_leads m
      LEFT JOIN motivated_seller_unlocks u ON m.id = u.lead_id AND u.user_id = ?
      ORDER BY m.is_featured DESC, m.created_at DESC
    `).all(req.user.role, req.user.id);

    // Hide contact details if not unlocked
    const processedLeads = leads.map((lead: any) => {
      if (!lead.is_unlocked && req.user.role !== 'admin') {
        const { contact_details, ...rest } = lead;
        return rest;
      }
      return lead;
    });

    res.json(processedLeads);
  });

  app.post("/api/motivated-sellers/:id/unlock", authenticate, (req: any, res) => {
    const leadId = req.params.id;
    const userId = req.user.id;

    const user = db.prepare("SELECT credits FROM users WHERE id = ?").get(userId);
    if (user.credits < 1) {
      return res.status(400).json({ error: "Insufficient credits. Please purchase more credits to unlock this lead." });
    }

    try {
      db.transaction(() => {
        db.prepare("UPDATE users SET credits = credits - 1 WHERE id = ?").run(userId);
        db.prepare("INSERT INTO motivated_seller_unlocks (user_id, lead_id) VALUES (?, ?)").run(userId, leadId);
      })();
      res.json({ success: true });
    } catch (error: any) {
      if (error.message.includes('UNIQUE constraint failed')) {
        return res.json({ success: true, message: "Already unlocked" });
      }
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/credits/purchase", authenticate, (req: any, res) => {
    const { amount } = req.body; // number of credits
    if (!amount || amount < 1) return res.status(400).json({ error: "Invalid amount" });

    db.prepare("UPDATE users SET credits = credits + ? WHERE id = ?").run(amount, req.user.id);
    const updatedUser = db.prepare("SELECT credits FROM users WHERE id = ?").get(req.user.id);
    res.json({ success: true, credits: updatedUser.credits });
  });

  // Investor Verification
  app.post("/api/verification/request", authenticate, (req: any, res) => {
    const { fullName, companyName, experienceLevel } = req.body;
    if (!fullName || !experienceLevel) {
      return res.status(400).json({ error: "Full name and experience level are required" });
    }

    try {
      // Check if there's already a pending request
      const existing = db.prepare("SELECT id FROM verification_requests WHERE user_id = ? AND status = 'pending'").get(req.user.id);
      if (existing) {
        return res.status(400).json({ error: "You already have a pending verification request" });
      }

      db.prepare(`
        INSERT INTO verification_requests (user_id, full_name, company_name, experience_level)
        VALUES (?, ?, ?, ?)
      `).run(req.user.id, fullName, companyName, experienceLevel);
      
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/admin/verification-requests", authenticate, (req: any, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });
    const requests = db.prepare(`
      SELECT vr.*, u.email, u.name as user_name
      FROM verification_requests vr
      JOIN users u ON vr.user_id = u.id
      WHERE vr.status = 'pending'
      ORDER BY vr.created_at DESC
    `).all();
    res.json(requests);
  });

  app.patch("/api/admin/verification-requests/:id", authenticate, (req: any, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });
    const { id } = req.params;
    const { status } = req.body; // 'approved' or 'rejected'

    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: "Invalid status" });
    }

    try {
      const request = db.prepare("SELECT user_id FROM verification_requests WHERE id = ?").get(id);
      if (!request) return res.status(404).json({ error: "Request not found" });

      db.transaction(() => {
        db.prepare("UPDATE verification_requests SET status = ? WHERE id = ?").run(status, id);
        if (status === 'approved') {
          db.prepare("UPDATE users SET is_verified_investor = 1 WHERE id = ?").run(request.user_id);
        }
      })();

      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Local Investment Reports
  app.get("/api/reports/local", authenticate, (req: any, res) => {
    const { city } = req.query;
    if (!city) return res.status(400).json({ error: "City is required" });

    try {
      // Aggregate data from deals in this city
      const stats = db.prepare(`
        SELECT 
          AVG(purchase_price) as avgPrice,
          AVG(estimated_yield) as avgYield,
          COUNT(*) as availableDeals,
          AVG(local_demand) as demandScore
        FROM deals 
        WHERE location LIKE ? AND status = 'approved'
      `).get(`%${city}%`);

      // If no deals found, provide some realistic mock data based on the city name
      // This ensures the page looks good even with a fresh database
      if (!stats.availableDeals || stats.availableDeals === 0) {
        const mockData: Record<string, any> = {
          'London': { avgPrice: 650000, avgYield: 4.2, demandScore: 9, topStrategy: 'HMO' },
          'Manchester': { avgPrice: 280000, avgYield: 6.8, demandScore: 8, topStrategy: 'BRRR' },
          'Birmingham': { avgPrice: 245000, avgYield: 6.2, demandScore: 7, topStrategy: 'Buy-to-Let' },
          'Liverpool': { avgPrice: 195000, avgYield: 7.5, demandScore: 8, topStrategy: 'SA' },
          'Leeds': { avgPrice: 220000, avgYield: 6.5, demandScore: 7, topStrategy: 'HMO' },
          'Sheffield': { avgPrice: 185000, avgYield: 7.1, demandScore: 6, topStrategy: 'Buy-to-Let' },
          'Glasgow': { avgPrice: 210000, avgYield: 7.8, demandScore: 7, topStrategy: 'BRRR' },
          'Newcastle': { avgPrice: 175000, avgYield: 7.4, demandScore: 6, topStrategy: 'SA' },
        };

        const cityData = mockData[city] || { avgPrice: 250000, avgYield: 5.5, demandScore: 5, topStrategy: 'Buy-to-Let' };
        return res.json({
          city,
          ...cityData,
          availableDeals: 0
        });
      }

      // Find most common strategy for this city
      const strategy = db.prepare(`
        SELECT investment_strategy, COUNT(*) as count
        FROM deals
        WHERE location LIKE ? AND status = 'approved'
        GROUP BY investment_strategy
        ORDER BY count DESC
        LIMIT 1
      `).get(`%${city}%`);

      res.json({
        city,
        avgPrice: Math.round(stats.avgPrice || 0),
        avgYield: parseFloat((stats.avgYield || 0).toFixed(1)),
        demandScore: Math.round(stats.demandScore || 5),
        availableDeals: stats.availableDeals,
        topStrategy: strategy?.investment_strategy || 'Buy-to-Let'
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/admin/scoring-config", authenticate, (req: any, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });
    const { weight_discount, weight_yield, weight_cashflow, weight_risk } = req.body;
    db.prepare(`
      UPDATE scoring_config 
      SET weight_discount = ?, weight_yield = ?, weight_cashflow = ?, weight_risk = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = 1
    `).run(weight_discount, weight_yield, weight_cashflow, weight_risk);
    res.json({ success: true });
  });

  // Featured Listings
  app.post("/api/listings/:type/:id/feature", authenticate, (req: any, res) => {
    const { type, id } = req.params;
    const { days, amount } = req.body;
    
    const table = type === 'deal' ? 'deals' : 'leads';
    const expiry = new Date();
    expiry.setDate(expiry.getDate() + days);
    
    db.prepare(`UPDATE ${table} SET is_featured = 1, featured_expiry = ? WHERE id = ?`).run(expiry.toISOString(), id);
    
    db.prepare(`
      INSERT INTO featured_payments (user_id, listing_id, listing_type, amount, duration_days)
      VALUES (?, ?, ?, ?, ?)
    `).run(req.user.id, id, type, amount, days);
    
    res.json({ success: true, expiry: expiry.toISOString() });
  });

  app.patch("/api/admin/listings/:type/:id/feature", authenticate, (req: any, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });
    const { type, id } = req.params;
    const { is_featured } = req.body;
    
    const table = type === 'deal' ? 'deals' : 'leads';
    db.prepare(`UPDATE ${table} SET is_featured = ? WHERE id = ?`).run(is_featured ? 1 : 0, id);
    
    res.json({ success: true });
  });

  function sendEmail(to: string, subject: string, body: string) {
    console.log(`[EMAIL MOCK] To: ${to}`);
    console.log(`[EMAIL MOCK] Subject: ${subject}`);
    console.log(`[EMAIL MOCK] Body: ${body}`);
    console.log('-----------------------------------');
  }

  function processDealAlerts(dealId: number) {
    const deal = db.prepare("SELECT * FROM deals WHERE id = ?").get(dealId);
    if (!deal) return;

    const discount_percentage = ((deal.estimated_market_value - deal.purchase_price) / deal.estimated_market_value) * 100;

    const alerts = db.prepare(`
      SELECT da.*, u.email, u.name 
      FROM deal_alerts da 
      JOIN users u ON da.user_id = u.id
    `).all();

    for (const alert of alerts) {
      let matches = true;

      // Location check (case insensitive partial match)
      if (alert.location && !deal.location.toLowerCase().includes(alert.location.toLowerCase())) {
        matches = false;
      }

      // Strategy check
      if (alert.strategy && alert.strategy !== deal.investment_strategy) {
        matches = false;
      }

      // Yield check
      if (alert.min_yield && deal.estimated_yield < alert.min_yield) {
        matches = false;
      }

      // Discount check
      if (alert.min_discount_percentage && discount_percentage < alert.min_discount_percentage) {
        matches = false;
      }

      // Price range check
      if (alert.min_price && deal.purchase_price < alert.min_price) {
        matches = false;
      }
      if (alert.max_price && deal.purchase_price > alert.max_price) {
        matches = false;
      }

      if (matches) {
        sendEmail(
          alert.email,
          `New Deal Match: ${deal.title} in ${deal.location}`,
          `Hi ${alert.name || 'Investor'},\n\nA new deal matching your criteria has been posted!\n\n` +
          `Property: ${deal.title}\n` +
          `Location: ${deal.location}\n` +
          `Price: £${deal.purchase_price.toLocaleString()}\n` +
          `Yield: ${deal.estimated_yield}%\n` +
          `Strategy: ${deal.investment_strategy}\n\n` +
          `View it now on Sure Deal Properties: ${process.env.APP_URL}/marketplace`
        );
      }
    }
  }

  function getPostcodeData(location: string) {
    // Simple mock postcode data generator based on location string
    const hash = location.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    const avgPrice = 150000 + (hash % 400000);
    const avgYield = 4 + (hash % 60) / 10;
    const demand = 3 + (hash % 70) / 10;
    
    return {
      avgPrice,
      avgYield,
      demand,
      comparables: [
        { address: "12 High Street", price: avgPrice * 0.95, date: "2 months ago" },
        { address: "45 Station Road", price: avgPrice * 1.05, date: "4 months ago" },
        { address: "7 Oak Avenue", price: avgPrice * 0.98, date: "6 months ago" }
      ]
    };
  }

  function analyzeDeal(dealId: number) {
    const deal = db.prepare("SELECT * FROM deals WHERE id = ?").get(dealId);
    if (!deal) return null;

    const config = db.prepare("SELECT * FROM scoring_config WHERE id = 1").get();
    const postcodeData = getPostcodeData(deal.location);
    
    // 1. Calculate Metrics
    const discount = ((deal.estimated_market_value - deal.purchase_price) / deal.estimated_market_value) * 100;
    const grossYield = (deal.estimated_rental_income * 12 / deal.purchase_price) * 100;
    
    // Assume 20% of rent for costs if not specified
    const annualCosts = deal.purchase_price * 0.02; // 2% maintenance etc
    const netYield = ((deal.estimated_rental_income * 12 - annualCosts) / deal.purchase_price) * 100;
    
    // Cashflow (assuming 75% LTV mortgage at 5% interest)
    const mortgageAmount = deal.purchase_price * 0.75;
    const monthlyInterest = (mortgageAmount * 0.05) / 12;
    const cashflow = deal.estimated_rental_income - monthlyInterest - (annualCosts / 12);
    
    // ROI (Cash on Cash)
    const deposit = deal.purchase_price * 0.25;
    const totalCashIn = deposit + (deal.refurbishment_estimate || 0);
    const annualCashflow = cashflow * 12;
    const roi = (annualCashflow / totalCashIn) * 100;

    // 2. Scoring (0-100)
    // Discount Score: 0% = 0, 30% = 100
    const discountScore = Math.min(Math.max(discount / 0.3, 0), 100);
    // Yield Score: 0% = 0, 12% = 100
    const yieldScore = Math.min(Math.max(netYield / 0.12, 0), 100);
    // Refurb Score: 0% = 100, 50% of price = 0
    const refurbRatio = (deal.refurbishment_estimate || 0) / deal.purchase_price;
    const refurbScore = Math.max(100 - (refurbRatio * 200), 0);
    // Local Demand Score: 1 = 10, 10 = 100
    const demandScore = (deal.local_demand || 5) * 10;
    
    // Postcode Score: Compare deal yield to postcode avg yield
    const yieldVsPostcode = (netYield / postcodeData.avgYield) * 100;
    const postcodeYieldScore = Math.min(Math.max(yieldVsPostcode, 0), 100);
    
    // Price Score: Compare deal price to postcode avg price
    const priceVsPostcode = (postcodeData.avgPrice / deal.purchase_price) * 100;
    const postcodePriceScore = Math.min(Math.max(priceVsPostcode, 0), 100);

    // Calculate final weighted score
    const dealScore = Math.round(
      (discountScore * 0.2) +
      (yieldScore * 0.2) +
      (refurbScore * 0.15) +
      (demandScore * 0.15) +
      (postcodeYieldScore * 0.15) +
      (postcodePriceScore * 0.15)
    );

    let riskLevel = 'low';
    if (dealScore < 40) riskLevel = 'high';
    else if (dealScore < 60) riskLevel = 'medium';

    const strengths = [];
    if (discount > 20) strengths.push("High discount to market value");
    if (netYield > 8) strengths.push("Strong rental yield");
    if (deal.local_demand >= 8) strengths.push("High local demand area");
    if (netYield > postcodeData.avgYield) strengths.push(`Yield outperforms postcode average (${postcodeData.avgYield}%)`);

    const risks = [];
    if (refurbRatio > 0.15) risks.push("Significant refurbishment required");
    if (netYield < 5) risks.push("Low net yield after costs");
    if (deal.local_demand <= 3) risks.push("Low local demand area");
    if (deal.purchase_price > postcodeData.avgPrice * 1.2) risks.push("Price is significantly above postcode average");

    const aiSummary = JSON.stringify({
      rating: dealScore >= 80 ? 'Excellent Deal' : dealScore >= 60 ? 'Good Deal' : dealScore >= 40 ? 'Average Deal' : 'High Risk',
      strengths,
      risks,
      suggestedStrategy: deal.investment_strategy || 'Buy-to-Let',
      postcodeInsights: {
        location: deal.location,
        avgPrice: postcodeData.avgPrice,
        avgYield: postcodeData.avgYield,
        demand: postcodeData.demand,
        comparables: postcodeData.comparables
      }
    });

    // 3. Save Score
    db.prepare("DELETE FROM deal_scores WHERE deal_id = ?").run(dealId);
    db.prepare(`
      INSERT INTO deal_scores (deal_id, calculated_yield, roi, cashflow, discount_percentage, deal_score, risk_level, ai_summary)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(dealId, netYield, roi, cashflow, discount, dealScore, riskLevel, aiSummary);

    return db.prepare("SELECT * FROM deal_scores WHERE deal_id = ?").get(dealId);
  }

  // --- Socket.io ---
  io.on("connection", (socket) => {
    console.log("User connected:", socket.id);

    socket.on("join", (userId) => {
      socket.join(`user_${userId}`);
    });

    socket.on("send_message", ({ senderId, receiverId, content }) => {
      const result = db.prepare("INSERT INTO messages (sender_id, receiver_id, content) VALUES (?, ?, ?)").run(senderId, receiverId, content);
      const message = { id: result.lastInsertRowid, senderId, receiverId, content, created_at: new Date().toISOString() };
      io.to(`user_${receiverId}`).emit("new_message", message);
      io.to(`user_${senderId}`).emit("new_message", message);
    });

    socket.on("disconnect", () => {
      console.log("User disconnected");
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
