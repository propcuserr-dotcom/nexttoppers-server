const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");

const app = express();
app.use(cors());
app.use(express.json());

// ==========================================
// FILE-BASED DATABASE (Server restart pe bhi data safe)
// ==========================================
const DATA_FILE = path.join(__dirname, "paidUsers.json");

// Load existing data
let paidUsers = {}; // { "phoneNumber": "expiry_date" }

try {
    if (fs.existsSync(DATA_FILE)) {
        const data = fs.readFileSync(DATA_FILE, "utf8");
        paidUsers = JSON.parse(data);
        console.log(`✅ Loaded ${Object.keys(paidUsers).length} paid users from file`);
    }
} catch (error) {
    console.error("Error loading data:", error);
}

// Save data to file
function savePaidUsers() {
    try {
        fs.writeFileSync(DATA_FILE, JSON.stringify(paidUsers, null, 2));
        console.log(`💾 Saved ${Object.keys(paidUsers).length} paid users to file`);
    } catch (error) {
        console.error("Error saving data:", error);
    }
}

// ==========================================
// SESSION STORAGE
// ==========================================
let users = {}; // { number: { sessionId } }

// ==========================================
// LOGIN API
// ==========================================
app.post("/login", (req, res) => {
    const { number, sessionId } = req.body;

    if (!number || !sessionId) {
        return res.json({ success: false, message: "Missing data" });
    }

    // If same number logs in from another device
    if (users[number] && users[number].sessionId !== sessionId) {
        users[number].sessionId = sessionId;
        return res.json({ success: true, kicked: true });
    }

    users[number] = { sessionId };
    res.json({ success: true });
});

// ==========================================
// CHECK SESSION API
// ==========================================
app.post("/check-session", (req, res) => {
    const { number, sessionId } = req.body;

    if (!users[number]) {
        return res.json({ valid: false });
    }

    if (users[number].sessionId !== sessionId) {
        return res.json({ valid: false, kicked: true });
    }

    res.json({ valid: true });
});

// ==========================================
// 🔥 CHECK ACCESS API (User ne payment ki ya nahi)
// ==========================================
app.get("/api/check-access/:phone", (req, res) => {
    const phone = req.params.phone;
    const expiry = paidUsers[phone];

    if (expiry && new Date(expiry) > new Date()) {
        res.json({ hasAccess: true, expiry: expiry });
    } else {
        // Agar expiry ho gayi hai toh delete karo
        if (expiry) {
            delete paidUsers[phone];
            savePaidUsers();
        }
        res.json({ hasAccess: false });
    }
});

  






// ==========================================
// CASHFREE WEBHOOK - IMPROVED VERSION
// ==========================================

app.post("/api/cashfree-webhook", async (req, res) => {
    console.log("📨 Webhook received at:", new Date().toISOString());
    console.log("📦 Full payload:", JSON.stringify(req.body, null, 2));
    
    // Immediately return 200
    res.status(200).send("OK");
    
    // Process in background
    setImmediate(() => {
        try {
            const payload = req.body;
            
            // 🔥 Multiple ways to extract payment status and phone
            let paymentStatus = payload.payment_status || 
                               payload.data?.payment?.payment_status ||
                               payload.order?.payment_status ||
                               payload.status;
            
            let phone = payload.customer_details?.customer_phone || 
                       payload.data?.customer_details?.customer_phone ||
                       payload.order?.customer_details?.customer_phone ||
                       payload.phone;
            
            let orderId = payload.order_id || 
                         payload.data?.order?.order_id ||
                         payload.order?.order_id;
            
            console.log(`🔍 Extracted - Status: ${paymentStatus}, Phone: ${phone}, Order: ${orderId}`);
            
            if (paymentStatus === "SUCCESS" && phone) {
                const expiryDate = new Date();
                expiryDate.setDate(expiryDate.getDate() + 30);
                
                paidUsers[phone] = expiryDate.toISOString();
                savePaidUsers();
                
                console.log(`✅✅✅ SUCCESS! Payment verified for ${phone}`);
                console.log(`📅 Access until: ${expiryDate}`);
                console.log(`📊 Total paid users: ${Object.keys(paidUsers).length}`);
            } else {
                console.log(`⚠️ Not a success payment. Status: ${paymentStatus}`);
            }
        } catch (error) {
            console.error("❌ Webhook processing error:", error);
        }
    });
});









// ==========================================
// MANUAL VERIFY API (Admin use)
// ==========================================
app.post("/api/verify-payment", async (req, res) => {
    const { phone, transaction_id } = req.body;
    
    if (!phone) {
        return res.json({ success: false, message: "Phone number required" });
    }
    
    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + 30);
    paidUsers[phone] = expiryDate.toISOString();
    savePaidUsers(); // 🔥 Save to file
    
    console.log(`🔑 Manual verification for ${phone}. Access until ${expiryDate}`);
    
    res.json({ success: true, expiry: expiryDate });
});

// ==========================================
// ADMIN API - Get all paid users
// ==========================================
app.get("/api/paid-users", (req, res) => {
    res.json({ paidUsers, count: Object.keys(paidUsers).length });
});

// ==========================================
// HEALTH CHECK
// ==========================================
app.get("/health", (req, res) => {
    res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

// ==========================================
// ROOT ENDPOINT
// ==========================================
app.get("/", (req, res) => {
    res.send("Server Running 🚀 | Cashfree Webhook Ready | Data Persistent");
});

// ==========================================
// START SERVER
// ==========================================
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`);
    console.log(`📍 Webhook URL: http://localhost:${PORT}/api/cashfree-webhook`);
    console.log(`📍 Health Check: http://localhost:${PORT}/health`);
    console.log(`📁 Data file: ${DATA_FILE}`);
});