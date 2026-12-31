
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const TelegramBot = require("node-telegram-bot-api");
const fs = require("fs");
const path = require("path");

const app = express();

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use(express.static(__dirname));

const PORT = process.env.PORT || 3000;
const TOKEN = process.env.BOT_TOKEN;
const ADMIN_ID = String(process.env.ADMIN_ID || "");

const DATA = path.join(__dirname, "data");
const BACKUP_FILE = path.join(DATA, "osama-store-backup.json");

if (!fs.existsSync(DATA)) {
  fs.mkdirSync(DATA, { recursive: true });
}

function read(file, fallback) {
  const filePath = path.join(DATA, file);

  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(fallback, null, 2));
  }

  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    console.error("Read error:", file, error.message);
    return fallback;
  }
}

function write(file, value) {
  fs.writeFileSync(
    path.join(DATA, file),
    JSON.stringify(value, null, 2)
  );
}

let products = read("products.json", []);
let orders = read("orders.json", []);
let settings = read("settings.json", {
  storeName: "OSAMA STORE",
  storeNameAr: "أسامة ستور",
  currency: "SDG",
  currencyName: "جنيه سوداني",
  theme: "black-gold"
});

if (typeof settings.acceptingOrders !== "boolean") {
  settings.acceptingOrders = true;
}

settings.address = "ولاية الجزيرة، مدينة المحيريبا، السوق الكبير بجانب جامع السوق";
settings.phone = "0969810867";
settings.openingHours = "يومياً من 8 صباحاً إلى 9 مساءً";

write("settings.json", settings);

const bot = TOKEN
  ? new TelegramBot(TOKEN, { polling: true })
  : null;

const sessions = new Map();

const STATUSES = [
  "جديد",
  "قيد المعالجة",
  "مكتمل",
  "ملغي"
];

function isAdmin(msg) {
  return Boolean(
    ADMIN_ID &&
    msg.chat &&
    String(msg.chat.id) === ADMIN_ID
  );
}

function adminOnly(msg) {
  if (!isAdmin(msg)) {
    if (bot) {
      bot.sendMessage(
        msg.chat.id,
        "غير مصرح لك باستخدام هذا الأمر."
      );
    }
    return false;
  }

  return true;
}

function saveOrders() {
  write("orders.json", orders);
}

function saveProducts() {
  write("products.json", products);
}

function getStatus(order) {
  return order.status || "جديد";
}

function addHistory(order, oldStatus, newStatus) {
  if (!Array.isArray(order.history)) {
    order.history = [];
  }

  order.history.push({
    oldStatus,
    newStatus,
    date: new Date().toISOString()
  });
}

function changeOrderStatus(order, status) {
  const oldStatus = getStatus(order);

  if (oldStatus === status) return false;

  order.status = status;
  addHistory(order, oldStatus, status);

  return true;
}

function orderText(order) {
  return (
    "📦 طلب رقم: " + order.id + "\n" +
    "النوع: " + (order.type || "طلب من المتجر") + "\n" +
    "الاسم: " + order.name + "\n" +
    "الهاتف: " + order.phone + "\n" +
    "موقع الزبون: " + (order.location || "غير محدد") + "\n" +
    "التفاصيل: " + (order.product || order.details || "غير محدد") + "\n" +
    "الحالة: " + getStatus(order) + "\n" +
    "التاريخ: " + (order.date || "غير محدد")
  );
}

function showOrders(chatId, list, title) {
  if (!list.length) {
    return bot.sendMessage(
      chatId,
      "لا توجد طلبات في هذا القسم حالياً."
    );
  }

  bot.sendMessage(chatId, title);

  list.slice(-15).reverse().forEach(order => {
    bot.sendMessage(chatId, orderText(order));
  });
}

function findOrder(id) {
  return orders.find(order => String(order.id) === String(id));
}

function storeInfoText() {
  return (
    "🏪 OSAMA STORE | أسامة ستور\n\n" +
    "📍 العنوان:\n" + settings.address + "\n\n" +
    "📞 الهاتف: " + settings.phone + "\n\n" +
    "🕒 ساعات العمل:\n" + settings.openingHours + "\n\n" +
    "حالة استقبال الطلبات: " +
    (settings.acceptingOrders ? "مفتوح" : "متوقف")
  );
}

function createBackup() {
  const backup = {
    app: "OSAMA STORE",
    backupDate: new Date().toISOString(),
    products,
    orders,
    settings
  };

  fs.writeFileSync(
    BACKUP_FILE,
    JSON.stringify(backup, null, 2)
  );

  return BACKUP_FILE;
}

// أوامر Telegram
if (bot) {

  bot.onText(/^\/start$/, msg => {
    bot.sendMessage(
      msg.chat.id,
      "أهلاً بك في OSAMA STORE 📱\n\n" +
      "بيع وشراء وصيانة الجوالات.\n\n" +
      storeInfoText()
    );
  });

  // لوحة الإدارة
  bot.onText(/^\/admin$/, msg => {
    if (!adminOnly(msg)) return;

    bot.sendMessage(
      msg.chat.id,
      "👑 لوحة إدارة أسامة ستور\n\n" +

      "📱 المنتجات:\n" +
      "/addproduct - إضافة منتج\n" +
      "/products - عرض المنتجات\n" +
      "/editproduct - تعديل منتج\n" +
      "/deleteproduct - حذف منتج\n\n" +

      "📦 الطلبات:\n" +
      "/orders - جميع الطلبات\n" +
      "/neworders - الطلبات الجديدة\n" +
      "/processing - قيد المعالجة\n" +
      "/completed - الطلبات المكتملة\n" +
      "/cancelled - الطلبات الملغية\n" +
      "/setstatus - تغيير حالة طلب\n" +
      "/cancelorder - إلغاء طلب\n" +
      "/restoreorder - استرجاع طلب ملغي\n" +
      "/orderhistory - سجل تغييرات طلب\n" +
      "/serviceorders - طلبات الخدمات\n\n" +

      "📊 التقارير:\n" +
      "/stats - الإحصائيات\n\n" +

      "💾 النسخ الاحتياطي:\n" +
      "/backup - إنشاء نسخة احتياطية\n" +
      "/restore - استرجاع نسخة احتياطية\n\n" +

      "🏪 المتجر:\n" +
      "/storeinfo - معلومات المحل\n" +
      "/storestatus - تشغيل أو إيقاف الطلبات\n\n" +

      "/cancel - إلغاء العملية الحالية"
    );
  });

  // معلومات المحل
  bot.onText(/^\/storeinfo$/, msg => {
    if (!adminOnly(msg)) return;
    bot.sendMessage(msg.chat.id, storeInfoText());
  });

  // حالة استقبال الطلبات
  bot.onText(/^\/storestatus$/, msg => {
    if (!adminOnly(msg)) return;

    settings.acceptingOrders = !settings.acceptingOrders;
    write("settings.json", settings);

    bot.sendMessage(
      msg.chat.id,
      settings.acceptingOrders
        ? "✅ تم تشغيل استقبال الطلبات."
        : "⛔ تم إيقاف استقبال الطلبات."
    );
  });

  // الإحصائيات
  bot.onText(/^\/stats$/, msg => {
    if (!adminOnly(msg)) return;

    const counts = {
      new: orders.filter(o => getStatus(o) === "جديد").length,
      processing: orders.filter(o => getStatus(o) === "قيد المعالجة").length,
      completed: orders.filter(o => getStatus(o) === "مكتمل").length,
      cancelled: orders.filter(o => getStatus(o) === "ملغي").length
    };

    bot.sendMessage(
      msg.chat.id,
      "📊 إحصائيات المتجر\n\n" +
      "📱 المنتجات: " + products.length + "\n" +
      "📦 إجمالي الطلبات: " + orders.length + "\n\n" +
      "🆕 جديدة: " + counts.new + "\n" +
      "⏳ قيد المعالجة: " + counts.processing + "\n" +
      "✅ مكتملة: " + counts.completed + "\n" +
      "❌ ملغية: " + counts.cancelled
    );
  });

  // عرض المنتجات
  bot.onText(/^\/products$/, msg => {
    if (!adminOnly(msg)) return;

    if (!products.length) {
      return bot.sendMessage(msg.chat.id, "لا توجد منتجات حالياً.");
    }

    products.forEach(p => {
      bot.sendMessage(
        msg.chat.id,
        "📱 " + p.name + "\n" +
        "رقم المنتج: " + p.id + "\n" +
        "السعر: " + p.price + " جنيه سوداني\n" +
        "الحالة: " + p.condition
      );
    });
  });

  // إضافة منتج
  bot.onText(/^\/addproduct$/, msg => {
    if (!adminOnly(msg)) return;

    sessions.set(String(msg.chat.id), {
      step: "name",
      product: {}
    });

    bot.sendMessage(
      msg.chat.id,
      "➕ إضافة منتج جديد\n\nأرسل اسم المنتج:"
    );
  });

  // حذف منتج
  bot.onText(/^\/deleteproduct$/, msg => {
    if (!adminOnly(msg)) return;

    sessions.set(String(msg.chat.id), {
      step: "delete"
    });

    bot.sendMessage(
      msg.chat.id,
      "أرسل رقم المنتج الذي تريد حذفه."
    );
  });

  // تعديل منتج
  bot.onText(/^\/editproduct$/, msg => {
    if (!adminOnly(msg)) return;

    sessions.set(String(msg.chat.id), {
      step: "edit_id"
    });

    bot.sendMessage(
      msg.chat.id,
      "✏️ تعديل منتج\n\nأرسل رقم المنتج."
    );
  });

  // جميع الطلبات
  bot.onText(/^\/orders$/, msg => {
    if (!adminOnly(msg)) return;
    showOrders(msg.chat.id, orders, "📦 جميع الطلبات:");
  });

  // الطلبات الجديدة
  bot.onText(/^\/neworders$/, msg => {
    if (!adminOnly(msg)) return;

    showOrders(
      msg.chat.id,
      orders.filter(o => getStatus(o) === "جديد"),
      "🆕 الطلبات الجديدة:"
    );
  });

  // قيد المعالجة
  bot.onText(/^\/processing$/, msg => {
    if (!adminOnly(msg)) return;

    showOrders(
      msg.chat.id,
      orders.filter(o => getStatus(o) === "قيد المعالجة"),
      "⏳ الطلبات قيد المعالجة:"
    );
  });

  // المكتملة
  bot.onText(/^\/completed$/, msg => {
    if (!adminOnly(msg)) return;

    showOrders(
      msg.chat.id,
      orders.filter(o => getStatus(o) === "مكتمل"),
      "✅ الطلبات المكتملة:"
    );
  });

  // الملغية
  bot.onText(/^\/cancelled$/, msg => {
    if (!adminOnly(msg)) return;

    showOrders(
      msg.chat.id,
      orders.filter(o => getStatus(o) === "ملغي"),
      "❌ الطلبات الملغية:"
    );
  });

  // طلبات الخدمات
  bot.onText(/^\/serviceorders$/, msg => {
    if (!adminOnly(msg)) return;

    const list = orders.filter(o =>
      o.type && o.type !== "طلب من المتجر"
    );

    showOrders(msg.chat.id, list, "🔧 طلبات الخدمات:");
  });

  // تغيير حالة طلب
  bot.onText(/^\/setstatus$/, msg => {
    if (!adminOnly(msg)) return;

    sessions.set(String(msg.chat.id), {
      step: "status_id"
    });

    bot.sendMessage(
      msg.chat.id,
      "أرسل رقم الطلب الذي تريد تغيير حالته."
    );
  });

  // إلغاء طلب
  bot.onText(/^\/cancelorder$/, msg => {
    if (!adminOnly(msg)) return;

    sessions.set(String(msg.chat.id), {
      step: "cancel_order"
    });

    bot.sendMessage(
      msg.chat.id,
      "❌ أرسل رقم الطلب الذي تريد إلغاءه."
    );
  });

  // استرجاع طلب
  bot.onText(/^\/restoreorder$/, msg => {
    if (!adminOnly(msg)) return;

    sessions.set(String(msg.chat.id), {
      step: "restore_order"
    });

    bot.sendMessage(
      msg.chat.id,
      "♻️ أرسل رقم الطلب الملغي الذي تريد استرجاعه."
    );
  });

  // سجل الطلب
  bot.onText(/^\/orderhistory$/, msg => {
    if (!adminOnly(msg)) return;

    sessions.set(String(msg.chat.id), {
      step: "history_id"
    });

    bot.sendMessage(
      msg.chat.id,
      "📜 أرسل رقم الطلب لعرض سجل التغييرات."
    );
  });

  // النسخ الاحتياطي
  bot.onText(/^\/backup$/, async msg => {
    if (!adminOnly(msg)) return;

    try {
      const file = createBackup();

      await bot.sendDocument(
        msg.chat.id,
        file,
        {
          caption: "💾 نسخة احتياطية من OSAMA STORE\nاحتفظ بهذا الملف خارج Render."
        }
      );
    } catch (error) {
      console.error("Backup error:", error.message);
      bot.sendMessage(msg.chat.id, "تعذر إنشاء النسخة الاحتياطية.");
    }
  });

  // استرجاع نسخة احتياطية
  bot.onText(/^\/restore$/, msg => {
    if (!adminOnly(msg)) return;

    sessions.set(String(msg.chat.id), {
      step: "restore_file"
    });

    bot.sendMessage(
      msg.chat.id,
      "⚠️ استرجاع نسخة احتياطية\n\n" +
      "أرسل ملف JSON الذي حصلت عليه من أمر /backup.\n" +
      "سيتم استبدال المنتجات والطلبات الحالية بمحتويات النسخة."
    );
  });

  // إلغاء العملية
  bot.onText(/^\/cancel$/, msg => {
    if (!adminOnly(msg)) return;

    sessions.delete(String(msg.chat.id));
    bot.sendMessage(msg.chat.id, "تم إلغاء العملية.");
  });

  // استقبال الرسائل والملفات
  bot.on("message", async msg => {
    if (!msg.chat || !isAdmin(msg)) return;

    const chatId = String(msg.chat.id);
    const session = sessions.get(chatId);

    if (!session || !msg.from) return;

    if (msg.text && msg.text.startsWith("/")) return;

    // استرجاع النسخة الاحتياطية
    if (session.step === "restore_file") {
      if (!msg.document || !msg.document.file_name ||
          !msg.document.file_name.toLowerCase().endsWith(".json")) {
        return bot.sendMessage(chatId, "أرسل ملف JSON صحيحاً.");
      }

      try {
        const url = await bot.getFileLink(msg.document.file_id);
        const response = await fetch(url);

        if (!response.ok) {
          throw new Error("Download failed");
        }

        const backup = await response.json();

        if (
          backup.app !== "OSAMA STORE" ||
          !Array.isArray(backup.products) ||
          !Array.isArray(backup.orders) ||
          !backup.settings ||
          typeof backup.settings !== "object"
        ) {
          throw new Error("Invalid backup format");
        }

        products = backup.products;
        orders = backup.orders;
        settings = {
          ...settings,
          ...backup.settings
        };

        saveProducts();
        saveOrders();
        write("settings.json", settings);

        sessions.delete(chatId);

        return bot.sendMessage(
          chatId,
          "✅ تم استرجاع النسخة الاحتياطية بنجاح.\n\n" +
          "المنتجات: " + products.length + "\n" +
          "الطلبات: " + orders.length
        );
      } catch (error) {
        console.error("Restore error:", error.message);
        return bot.sendMessage(
          chatId,
          "تعذر استرجاع الملف. تأكد أنه ملف نسخة احتياطية صحيح."
        );
      }
    }

    // إضافة منتج: الاسم
    if (session.step === "name") {
      if (!msg.text || msg.text.length > 100) {
        return bot.sendMessage(chatId, "أرسل اسماً صحيحاً للمنتج.");
      }

      session.product.name = msg.text.trim();
      session.step = "price";

      return bot.sendMessage(
        chatId,
        "أرسل سعر المنتج بالجنيه السوداني:"
      );
    }

    // إضافة منتج: السعر
    if (session.step === "price") {
      const price = Number(msg.text);

      if (!Number.isFinite(price) || price <= 0) {
        return bot.sendMessage(chatId, "أرسل سعراً رقمياً صحيحاً.");
      }

      session.product.price = price;
      session.step = "condition";

      return bot.sendMessage(
        chatId,
        "حدد حالة المنتج:\n1 - جديد\n2 - مستعمل"
      );
    }

    // إضافة منتج: الحالة
    if (session.step === "condition") {
      if (msg.text !== "1" && msg.text !== "2") {
        return bot.sendMessage(
          chatId,
          "أرسل 1 للجديد أو 2 للمستعمل."
        );
      }

      session.product.condition =
        msg.text === "1" ? "جديد" : "مستعمل";

      session.step = "photo";

      return bot.sendMessage(
        chatId,
        "أرسل صورة المنتج الآن كصورة Telegram."
      );
    }

    // إضافة منتج: الصورة
    if (session.step === "photo") {
      if (!msg.photo || !msg.photo.length) {
        return bot.sendMessage(chatId, "أرسل صورة وليس نصاً.");
      }

      session.product.photo =
        msg.photo[msg.photo.length - 1].file_id;

      session.product.id = Date.now();

      products.push(session.product);
      saveProducts();

      sessions.delete(chatId);

      return bot.sendMessage(
        chatId,
        "✅ تمت إضافة المنتج بنجاح!\n\n" +
        "الاسم: " + session.product.name + "\n" +
        "السعر: " + session.product.price + " جنيه سوداني\n" +
        "الحالة: " + session.product.condition + "\n" +
        "رقم المنتج: " + session.product.id
      );
    }

    // حذف منتج
    if (session.step === "delete") {
      const id = Number(msg.text);

      if (!Number.isFinite(id)) {
        return bot.sendMessage(chatId, "أرسل رقم المنتج الصحيح.");
      }

      const oldLength = products.length;
      products = products.filter(p => String(p.id) !== String(id));

      if (products.length === oldLength) {
        return bot.sendMessage(chatId, "لم يتم العثور على المنتج.");
      }

      saveProducts();
      sessions.delete(chatId);

      return bot.sendMessage(chatId, "✅ تم حذف المنتج بنجاح.");
    }

    // تعديل منتج: الرقم
    if (session.step === "edit_id") {
      const product = products.find(
        p => String(p.id) === String(msg.text)
      );

      if (!product) {
        return bot.sendMessage(chatId, "لم يتم العثور على المنتج.");
      }

      session.productId = product.id;
      session.step = "edit_field";

      return bot.sendMessage(
        chatId,
        "اختر ما تريد تعديله:\n" +
        "1 - الاسم\n" +
        "2 - السعر\n" +
        "3 - الحالة"
      );
    }

    // تعديل منتج: الحقل
    if (session.step === "edit_field") {
      const product = products.find(
        p => String(p.id) === String(session.productId)
      );

      if (!product) {
        sessions.delete(chatId);
        return bot.sendMessage(chatId, "المنتج غير موجود.");
      }

      if (!["1", "2", "3"].includes(msg.text)) {
        return bot.sendMessage(chatId, "اختر 1 أو 2 أو 3.");
      }

      session.field = msg.text;
      session.step = "edit_value";

      if (msg.text === "1") {
        return bot.sendMessage(chatId, "أرسل الاسم الجديد:");
      }

      if (msg.text === "2") {
        return bot.sendMessage(chatId, "أرسل السعر الجديد:");
      }

      return bot.sendMessage(
        chatId,
        "أرسل الحالة:\n1 - جديد\n2 - مستعمل"
      );
    }

    // تعديل منتج: القيمة
    if (session.step === "edit_value") {
      const product = products.find(
        p => String(p.id) === String(session.productId)
      );

      if (!product) {
        sessions.delete(chatId);
        return bot.sendMessage(chatId, "المنتج غير موجود.");
      }

      if (session.field === "1") {
        if (!msg.text || msg.text.length > 100) {
          return bot.sendMessage(chatId, "أرسل اسماً صحيحاً.");
        }

        product.name = msg.text.trim();
      }

      if (session.field === "2") {
        const price = Number(msg.text);

        if (!Number.isFinite(price) || price <= 0) {
          return bot.sendMessage(chatId, "أرسل سعراً صحيحاً.");
        }

        product.price = price;
      }

      if (session.field === "3") {
        if (msg.text !== "1" && msg.text !== "2") {
          return bot.sendMessage(chatId, "أرسل 1 أو 2.");
        }

        product.condition = msg.text === "1" ? "جديد" : "مستعمل";
      }

      saveProducts();
      sessions.delete(chatId);

      return bot.sendMessage(chatId, "✅ تم تعديل المنتج بنجاح.");
    }

    // تغيير حالة الطلب: الرقم
    if (session.step === "status_id") {
      const order = findOrder(msg.text);

      if (!order) {
        return bot.sendMessage(chatId, "لم يتم العثور على الطلب.");
      }

      session.orderId = order.id;
      session.step = "status_value";

      return bot.sendMessage(
        chatId,
        "اختر الحالة الجديدة:\n" +
        "1 - جديد\n" +
        "2 - قيد المعالجة\n" +
        "3 - مكتمل\n" +
        "4 - ملغي"
      );
    }

    // تغيير حالة الطلب: الحالة
    if (session.step === "status_value") {
      const choices = {
        "1": "جديد",
        "2": "قيد المعالجة",
        "3": "مكتمل",
        "4": "ملغي"
      };

      const status = choices[msg.text];

      if (!status) {
        return bot.sendMessage(chatId, "اختر رقماً من 1 إلى 4.");
      }

      const order = findOrder(session.orderId);

      if (!order) {
        sessions.delete(chatId);
        return bot.sendMessage(chatId, "الطلب غير موجود.");
      }

      const changed = changeOrderStatus(order, status);
      saveOrders();
      sessions.delete(chatId);

      return bot.sendMessage(
        chatId,
        changed
          ? "✅ تم تغيير حالة الطلب إلى: " + status
          : "حالة الطلب هي بالفعل: " + status
      );
    }

    // إلغاء طلب
    if (session.step === "cancel_order") {
      const order = findOrder(msg.text);

      if (!order) {
        return bot.sendMessage(chatId, "لم يتم العثور على الطلب.");
      }

      if (getStatus(order) === "ملغي") {
        sessions.delete(chatId);
        return bot.sendMessage(chatId, "الطلب ملغي بالفعل.");
      }

      changeOrderStatus(order, "ملغي");
      saveOrders();
      sessions.delete(chatId);

      return bot.sendMessage(chatId, "❌ تم إلغاء الطلب والاحتفاظ به في السجل.");
    }

    // استرجاع طلب ملغي
    if (session.step === "restore_order") {
      const order = findOrder(msg.text);

      if (!order) {
        return bot.sendMessage(chatId, "لم يتم العثور على الطلب.");
      }

      if (getStatus(order) !== "ملغي") {
        sessions.delete(chatId);
        return bot.sendMessage(chatId, "هذا الطلب ليس ملغياً.");
      }

      changeOrderStatus(order, "جديد");
      saveOrders();
      sessions.delete(chatId);

      return bot.sendMessage(chatId, "♻️ تم استرجاع الطلب إلى حالة جديد.");
    }

    // سجل تغييرات الطلب
    if (session.step === "history_id") {
      const order = findOrder(msg.text);

      if (!order) {
        return bot.sendMessage(chatId, "لم يتم العثور على الطلب.");
      }

      const history = Array.isArray(order.history)
        ? order.history
        : [];

      let message = "📜 سجل الطلب رقم: " + order.id + "\n\n";

      message += "الحالة الحالية: " + getStatus(order) + "\n";
      message += "تاريخ الطلب: " + (order.date || "غير محدد") + "\n\n";

      if (!history.length) {
        message += "لا توجد تغييرات مسجلة لهذا الطلب.";
      } else {
        history.forEach((item, index) => {
          message +=
            (index + 1) + ". " +
            item.oldStatus + " ← " + item.newStatus + "\n" +
            "التاريخ: " + item.date + "\n\n";
        });
      }

      sessions.delete(chatId);

      return bot.sendMessage(chatId, message);
    }
  });

  bot.on("polling_error", error => {
    console.error("Telegram polling error:", error.message);
  });
}

// بيانات المتجر العامة
app.get("/api/store", (req, res) => {
  res.json({
    name: settings.storeName,
    nameAr: settings.storeNameAr,
    currency: settings.currency,
    currencyName: settings.currencyName,
    address: settings.address,
    phone: settings.phone,
    openingHours: settings.openingHours,
    acceptingOrders: settings.acceptingOrders
  });
});

// المنتجات
app.get("/api/products", (req, res) => {
  res.json(
    products.map(p => ({
      id: p.id,
      name: p.name,
      price: p.price,
      condition: p.condition,
      image: "/api/products/" + p.id + "/image"
    }))
  );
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

// استقبال طلبات المتجر والخدمات
app.post("/api/orders", (req, res) => {
  const body = req.body || {};

  const name = body.name;
  const phone = body.phone;
  const location = body.location;
  const product = body.product || body.details;
  const type = body.type || "طلب من المتجر";

  if (!settings.acceptingOrders) {
    return res.status(503).json({
      success: false,
      message: "استقبال الطلبات متوقف حالياً. يرجى التواصل مع المحل."
    });
  }

  if (
    !name || !phone || !location || !product ||
    typeof name !== "string" ||
    typeof phone !== "string" ||
    typeof location !== "string" ||
    typeof product !== "string" ||
    typeof type !== "string"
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
    product: product.trim().slice(0, 1000),
    type: type.trim().slice(0, 100),
    status: "جديد",
    date: new Date().toISOString(),
    history: []
  };

  if (
    !order.name ||
    !order.phone ||
    !order.location ||
    !order.product
  ) {
    return res.status(400).json({
      success: false,
      message: "يرجى إكمال جميع بيانات الطلب."
    });
  }

  try {
    orders.push(order);
    saveOrders();

    if (bot && ADMIN_ID) {
      bot.sendMessage(
        ADMIN_ID,
        "📦 طلب جديد - OSAMA STORE\n\n" +
        orderText(order) + "\n\n" +
        "📍 عنوان المحل:\n" + settings.address
      ).catch(error => {
        console.error("Telegram notification error:", error.message);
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
