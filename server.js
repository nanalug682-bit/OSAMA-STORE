
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const TelegramBot = require("node-telegram-bot-api");
const fs = require("fs");
const path = require("path");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

const PORT = process.env.PORT || 3000;
const TOKEN = process.env.BOT_TOKEN;
const ADMIN_ID = String(process.env.ADMIN_ID || "");

const DATA = path.join(__dirname, "data");

if (!fs.existsSync(DATA)) fs.mkdirSync(DATA);

function read(file, fallback) {
  const p = path.join(DATA, file);
  if (!fs.existsSync(p)) fs.writeFileSync(p, JSON.stringify(fallback));
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function write(file, value) {
  fs.writeFileSync(
    path.join(DATA, file),
    JSON.stringify(value, null, 2)
  );
}

let products = read("products.json", []);
let orders = read("orders.json", []);

let bot;

if (TOKEN) {
  bot = new TelegramBot(TOKEN, { polling: true });

  bot.onText(/^\/start$/, msg => {
    bot.sendMessage(
      msg.chat.id,
      "أهلاً بك في OSAMA STORE 📱\nبيع وشراء وصيانة الجوالات."
    );
  });

  bot.onText(/^\/admin$/, msg => {
    if (String(msg.chat.id) !== ADMIN_ID) return;

    bot.sendMessage(msg.chat.id,
      "لوحة إدارة أسامة ستور\n\n" +
      "/stats - الإحصائيات\n" +
      "/products - المنتجات\n" +
      "/orders - الطلبات"
    );
  });

  bot.onText(/^\/stats$/, msg => {
    if (String(msg.chat.id) !== ADMIN_ID) return;

    bot.sendMessage(msg.chat.id,
      "📊 إحصائيات المتجر\n" +
      "المنتجات: " + products.length + "\n" +
      "الطلبات: " + orders.length
    );
  });

  bot.onText(/^\/products$/, msg => {
    if (String(msg.chat.id) !== ADMIN_ID) return;

    bot.sendMessage(msg.chat.id,
      "عدد المنتجات: " + products.length
    );
  });

  bot.onText(/^\/orders$/, msg => {
    if (String(msg.chat.id) !== ADMIN_ID) return;

    bot.sendMessage(msg.chat.id,
      "عدد الطلبات: " + orders.length
    );
  });
}

app.get("/api/products", (req, res) => {
  res.json(products);
});

app.post("/api/orders", (req, res) => {
  const { name, phone, type, details } = req.body;

  if (!name || !phone || !type || !details) {
    return res.status(400).json({
      success: false,
      message: "أكمل بيانات الطلب"
    });
  }

  const order = {
    id: Date.now(),
    name,
    phone,
    type,
    details,
    status: "جديد",
    date: new Date().toISOString()
  };

  orders.push(order);
  write("orders.json", orders);

  if (bot && ADMIN_ID) {
    bot.sendMessage(ADMIN_ID,
      "📦 طلب جديد في أسامة ستور\n\n" +
      "رقم: " + order.id + "\n" +
      "الاسم: " + name + "\n" +
      "الهاتف: " + phone + "\n" +
      "النوع: " + type + "\n" +
      "التفاصيل: " + details
    ).catch(console.error);
  }

  res.json({
    success: true,
    orderId: order.id,
    message: "تم إرسال الطلب"
  });
});

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, () => {
  console.log("OSAMA STORE running on port " + PORT);
});
