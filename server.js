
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
      ).catch(error => console.error("Telegram error:", error.message));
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
