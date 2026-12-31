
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

if (!fs.existsSync(DATA)) {
  fs.mkdirSync(DATA, { recursive: true });
}

function read(file, fallback) {
  const filePath = path.join(DATA, file);

  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(fallback, null, 2));
  }

  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function write(file, value) {
  fs.writeFileSync(
    path.join(DATA, file),
    JSON.stringify(value, null, 2)
  );
}

let products = read("products.json", []);
let orders = read("orders.json", []);

const bot = TOKEN
  ? new TelegramBot(TOKEN, { polling: true })
  : null;

const sessions = new Map();

function isAdmin(msg) {
  return String(msg.chat.id) === ADMIN_ID;
}

function adminOnly(msg) {
  if (!isAdmin(msg)) {
    if (bot) {
      bot.sendMessage(msg.chat.id, "غير مصرح لك باستخدام هذا الأمر.");
    }
    return false;
  }
  return true;
}

// أوامر البوت
if (bot) {

  bot.onText(/^\/start$/, msg => {
    bot.sendMessage(
      msg.chat.id,
      "أهلاً بك في OSAMA STORE 📱\n\nبيع وشراء وصيانة الجوالات."
    );
  });

  bot.onText(/^\/admin$/, msg => {
    if (!adminOnly(msg)) return;

    bot.sendMessage(msg.chat.id,
      "👑 لوحة إدارة أسامة ستور\n\n" +
      "/addproduct - إضافة منتج\n" +
      "/products - عرض المنتجات\n" +
      "/deleteproduct - حذف منتج\n" +
      "/orders - الطلبات\n" +
      "/stats - الإحصائيات\n" +
      "/cancel - إلغاء العملية"
    );
  });

  bot.onText(/^\/stats$/, msg => {
    if (!adminOnly(msg)) return;

    bot.sendMessage(msg.chat.id,
      "📊 إحصائيات المتجر\n\n" +
      "المنتجات: " + products.length + "\n" +
      "الطلبات: " + orders.length
    );
  });

  bot.onText(/^\/products$/, msg => {
    if (!adminOnly(msg)) return;

    if (!products.length) {
      return bot.sendMessage(msg.chat.id, "لا توجد منتجات حالياً.");
    }

    products.forEach(p => {
      bot.sendMessage(msg.chat.id,
        "📱 " + p.name + "\n" +
        "رقم المنتج: " + p.id + "\n" +
        "السعر: " + p.price + " جنيه سوداني\n" +
        "الحالة: " + p.condition
      );
    });
  });

  bot.onText(/^\/addproduct$/, msg => {
    if (!adminOnly(msg)) return;

    sessions.set(String(msg.chat.id), {
      step: "name",
      product: {}
    });

    bot.sendMessage(msg.chat.id,
      "➕ إضافة منتج جديد\n\nأرسل اسم المنتج:"
    );
  });

  bot.onText(/^\/deleteproduct$/, msg => {
    if (!adminOnly(msg)) return;

    sessions.set(String(msg.chat.id), {
      step: "delete"
    });

    bot.sendMessage(msg.chat.id,
      "أرسل رقم المنتج الذي تريد حذفه.\nاستخدم /products لمعرفة الأرقام."
    );
  });

  bot.onText(/^\/orders$/, msg => {
    if (!adminOnly(msg)) return;

    if (!orders.length) {
      return bot.sendMessage(msg.chat.id, "لا توجد طلبات حالياً.");
    }

    orders.slice(-10).reverse().forEach(o => {
      bot.sendMessage(msg.chat.id,
        "📦 طلب رقم: " + o.id + "\n" +
        "الاسم: " + o.name + "\n" +
        "الهاتف: " + o.phone + "\n" +
        "الولاية والمدينة: " + (o.location || "غير محدد") + "\n" +
        "المنتج المطلوب: " + (o.product || o.details || "غير محدد") + "\n" +
        "الحالة: " + o.status
      );
    });
  });

  bot.onText(/^\/cancel$/, msg => {
    if (!adminOnly(msg)) return;

    sessions.delete(String(msg.chat.id));
    bot.sendMessage(msg.chat.id, "تم إلغاء العملية.");
  });

  // استقبال خطوات إضافة وحذف المنتجات
  bot.on("message", async msg => {
    if (!msg.chat || !isAdmin(msg)) return;

    const chatId = String(msg.chat.id);
    const session = sessions.get(chatId);

    if (!session || !msg.from) return;
    if (msg.text && msg.text.startsWith("/")) return;

    if (session.step === "name") {
      if (!msg.text || msg.text.length > 100) {
        return bot.sendMessage(chatId, "أرسل اسماً صحيحاً للمنتج.");
      }

      session.product.name = msg.text;
      session.step = "price";

      return bot.sendMessage(chatId, "أرسل سعر المنتج بالجنيه السوداني:");
    }

    if (session.step === "price") {
      const price = Number(msg.text);

      if (!Number.isFinite(price) || price <= 0) {
        return bot.sendMessage(chatId, "أرسل سعراً رقمياً صحيحاً.");
      }

      session.product.price = price;
      session.step = "condition";

      return bot.sendMessage(chatId,
        "حدد حالة المنتج:\n1 - جديد\n2 - مستعمل"
      );
    }

    if (session.step === "condition") {
      if (msg.text !== "1" && msg.text !== "2") {
        return bot.sendMessage(chatId, "أرسل 1 للجديد أو 2 للمستعمل.");
      }

      session.product.condition = msg.text === "1" ? "جديد" : "مستعمل";
      session.step = "photo";

      return bot.sendMessage(chatId,
        "أرسل صورة المنتج الآن كصورة Telegram."
      );
    }

    if (session.step === "photo") {
      if (!msg.photo || !msg.photo.length) {
        return bot.sendMessage(chatId, "أرسل صورة وليس نصاً.");
      }

      session.product.photo = msg.photo[msg.photo.length - 1].file_id;
      session.product.id = Date.now();

      products.push(session.product);
      write("products.json", products);

      sessions.delete(chatId);

      return bot.sendMessage(chatId,
        "✅ تمت إضافة المنتج بنجاح!\n\n" +
        "الاسم: " + session.product.name + "\n" +
        "السعر: " + session.product.price + " جنيه سوداني\n" +
        "الحالة: " + session.product.condition + "\n" +
        "رقم المنتج: " + session.product.id
      );
    }

    if (session.step === "delete") {
      const id = Number(msg.text);

      if (!Number.isFinite(id)) {
        return bot.sendMessage(chatId, "أرسل رقم المنتج الصحيح.");
      }

      const oldLength = products.length;
      products = products.filter(p => p.id !== id);

      if (products.length === oldLength) {
        return bot.sendMessage(chatId, "لم يتم العثور على المنتج.");
      }

      write("products.json", products);
      sessions.delete(chatId);

      return bot.sendMessage(chatId, "✅ تم حذف المنتج بنجاح.");
    }
  });

  bot.on("polling_error", error => {
    console.error("Telegram polling error:", error.message);
  });
}

// عرض المنتجات
app.get("/api/products", (req, res) => {
  res.json(products.map(p => ({
    id: p.id,
    name: p.name,
    price: p.price,
    condition: p.condition,
    image: "/api/products/" + p.id + "/image"
  })));
});

// صور المنتجات
app.get("/api/products/:id/image", async (req, res) => {
  if (!bot) return res.sendStatus(404);

  const product = products.find(
    p => String(p.id) === req.params.id
  );

  if (!product || !product.photo) {
    return res.sendStatus(404);
  }

  try {
    const url = await bot.getFileLink(product.photo);
    res.redirect(url);
  } catch (error) {
    console.error("Image error:", error.message);
    res.sendStatus(404);
  }
});

// استقبال طلبات المتجر
app.post("/api/orders", (req, res) => {
  const { name, phone, location, product } = req.body || {};

  if (
    !name || !phone || !location || !product ||
    typeof name !== "string" ||
    typeof phone !== "string" ||
    typeof location !== "string" ||
    typeof product !== "string"
  ) {
    return res.status(400).json({
      success: false,
      message: "يرجى إكمال جميع بيانات الطلب."
    });
  }

  const order = {
    id: Date.now(),
    name: name.trim().slice(0, 100),
    phone: phone.trim().slice(0, 30),
    location: location.trim().slice(0, 150),
    product: product.trim().slice(0, 150),
    type: "طلب من المتجر",
    details: "المنتج: " + product.trim() +
      "\nالولاية والمدينة: " + location.trim(),
    status: "جديد",
    date: new Date().toISOString()
  };

  if (!order.name || !order.phone || !order.location || !order.product) {
    return res.status(400).json({
      success: false,
      message: "يرجى إكمال جميع بيانات الطلب."
    });
  }

  try {
    orders.push(order);
    write("orders.json", orders);

    if (bot && ADMIN_ID) {
      bot.sendMessage(ADMIN_ID,
        "📦 طلب جديد - OSAMA STORE\n\n" +
        "رقم الطلب: " + order.id + "\n" +
        "الاسم: " + order.name + "\n" +
        "الهاتف: " + order.phone + "\n" +
        "الولاية والمدينة: " + order.location + "\n" +
        "المنتج المطلوب: " + order.product
      ).catch(error => {
        console.error("Telegram error:", error.message);
      });
    }

    return res.json({
      success: true,
      orderId: order.id,
      message: "تم إرسال طلبك بنجاح."
    });

  } catch (error) {
    console.error("Order error:", error);

    return res.status(500).json({
      success: false,
      message: "حدث خطأ أثناء حفظ الطلب."
    });
  }
});

// الصفحة الرئيسية
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, () => {
  console.log("OSAMA STORE running on port " + PORT);
});
