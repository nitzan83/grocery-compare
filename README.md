# Grocery Compare

השוואת סל קניות — Hebrew-first Israeli grocery price comparison for online delivery and nearby physical branches.

Online prices come from official Price Transparency Law feeds. In-store branch prices come from CHP and stay separate from delivery totals. See `SPEC.md`, `PLAN.md`, and `AGENTS.md`.

```bash
npm install
npm run sync:prices
npm run sync:pharma
npm run record:snapshot -- --seed-from-git
# Optional: ingest official dumps named <storeId>-<branchId>-pricefull.xml.gz
npm run sync:prices -- --local-feeds uploads/
npm run build:extension
npm run dev
```

בכניסה ראשונה עם סל ריק מופיע מדריך קצר של 3 צעדים. אפשר להסתיר אותו ולפתוח שוב מ־**איך זה עובד?** בכותרת.

לשונית **פארם ותינוקות** (`/?mode=pharma`) משווה חיתולים, תמ״ל, מגבונים וטיפוח בין סופר-פארם אונליין, Be וגוד פארם לפי ברקוד מדויק מקבצי שקיפות המחירים. סל הסופרמרקט (`gc_basket`) וסל הפארם (`gc_pharma_basket`) נשמרים בנפרד.

אפשר להדביק רשימת קניות מוואטסאפ או מהערות בכפתור **הדבק רשימה מוואטסאפ** ולהוסיף את המוצרים לסל אחרי התאמה לקטלוג האמיתי.

רשימה משותפת לזוג נפתחת בלי חשבון: **צור רשימה משותפת**, שתפו את הקישור `/?list=...`, והפריטים מסתנכרנים בין שני הטלפונים. בלי `BLOB_READ_WRITE_TOKEN` הרשימות נשמרות מקומית ב־`/tmp/gc-couple-lists/`.

בדיקת זמני משלוח לפי כתובת זמינה מעל כרטיסי הרשתות: **בדוק זמני משלוח לפי כתובת**. הבדיקה קוראת רק לנקודות אורח ציבוריות ומציגה חלון אמיתי, כיסוי, או הודעת כשל — בלי זמנים מומצאים.

שינוי מחיר בכרטיס הרשת מחושב רק ממדידות יומיות אמיתיות ב־`data/history/`, ורק לפריטים שהברקוד שלהם הופיע בשתי המדידות. בלי שתי מדידות אין היסטוריה מומצאת.

מילוי עגלה בקליק לקרפור, רמי לוי, שופרסל, ויקטורי, חצי חינם ומחסני השוק זמין מכפתור **מלא עגלה** בכרטיס הרשת. בדסקטופ Chrome אפשר להתקין את התוסף מ־`/downloads/grocery-compare-extension.zip`. באייפון יש **מילוי מהיר בלי התקנות** (עובד ב-Safari וב-Chrome) ומילוי אוטומטי ב-Safari דרך `grocery-compare.user.js` ואפליקציית Userscripts. אפשר גם לשלוח את העגלה מהנייד ל-Chrome במחשב עם **שלח למחשב (Chrome)**: יוצרים קוד בתוסף, מזינים אותו בנייד, והמחשב ממלא את העגלה בחשבון המחובר. בלי `BLOB_READ_WRITE_TOKEN` החיבור נשמר מקומית ב־`/tmp/gc-remote-fill/`. התוסף וה-Userscript ממלאים רק את העגלה בלשונית המחוברת — בלי קופה, תשלום או שליחת הזמנה.

סוכן AI יכול להתחבר ל־`/api/mcp` (JSON-RPC / Streamable HTTP) ולקרוא ל־`search_products`, `compare_basket`, `check_delivery_slots` ו־`get_basket_handoff`. בלשונית **שלח לסוכן AI** נוצר קישור ל-24 שעות ב־`/api/basket-handoff/<token>` עם ברקודים, כמויות וקישורי חיפוש לרשת. בלי `BLOB_READ_WRITE_TOKEN` הקישורים נשמרים מקומית ב־`/tmp/gc-basket-handoff/`. הסוכן ממלא רק את העגלה — בלי תשלום.
