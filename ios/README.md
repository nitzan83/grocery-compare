# Grocery Compare לאייפון

אפליקציית SwiftUI מקורית למילוי עגלה באייפון, בלי אפליקציית Userscripts ובלי הגדרות של תוסף Safari.

האפליקציה פותחת את [Grocery Compare](https://grocery-compare-xi-virid.vercel.app) ב־`WKWebView` קבוע. כשלוחצים **מלא עגלה**, הסל עובר לגיליון מילוי מקורי שמריץ את `cart-filler.js` באתר הרשת. ההתחברות לשופרסל, רמי לוי, קרפור, ויקטורי, חצי חינם ומחסני השוק נשארת במכשיר (`WKWebsiteDataStore.default()`). האפליקציה לא ניגשת לקופה, לתשלום או לשליחת הזמנה.

## 3 צעדים להרצה על האייפון של ניצן

1. **Xcode (Mac):** התקינו [XcodeGen](https://github.com/yonaskolb/XcodeGen) (`brew install xcodegen`), ואז:
   ```bash
   cd ios
   xcodegen generate
   open GroceryCompare.xcodeproj
   ```
   חברו את האייפון, בחרו את המכשיר, ולחצו Run. עם Apple ID חינמי: Xcode → Settings → Accounts → הוסיפו את ה-Apple ID, ואז Signing & Capabilities → Team אישי. ייתכן שתצטרכו לאשר את המפתח באייפון תחת הגדרות → כללי → VPN וניהול מכשיר.

2. **TestFlight / חשבון מפתח בתשלום:** אחרי Archive ב-Xcode העלו ל-App Store Connect והתקינו מ-TestFlight. Bundle ID: `com.grocerycompare.ios`.

3. **שימוש:** פתחו את האפליקציה, בנו סל, לחצו **מלא עגלה**. אם זו הפעם הראשונה ברשת, התחברו בגיליון החנות. כשהמילוי מסתיים תופיע ההודעה **העגלה מלאה — המשך לתשלום באתר החנות**. סיימו את התשלום בעצמכם באתר הרשת.

אפשר גם להתחבר מראש בלשונית **חנויות**. העוגיות משותפות לגיליון המילוי.

## איך המילוי עובד בתוך האפליקציה

- `GroceryCompareWebView` טוען את האתר ומזריק `bridge.js` ב־`atDocumentStart`.
- הגשר מסמן `window.__GC_IOS_APP__ = true` ו־`document.documentElement.dataset.gcUserscript = "ios-app-1.0"`, כך שהאתר מזהה את האפליקציה בלי Userscripts.
- ניווט או לחיצה לקישור רשת עם `?gc_fill=...` / `#gc_fill=...` נפתחים ב־`StoreCartFillerSheet`.
- גיליון המילוי מזריק את `cart-filler.js` (שש הרשתות) ב־`atDocumentEnd`, ומציג HUD מקורי: `ממלא עגלה: 3/10 · חלב 3%`, השהיה/עצירה, ובסיום המשך לתשלום באתר החנות.

## Safari (אופציונלי)

מי שמעדיף Safari יכול להפעיל את ההרחבה המצורפת במתג אחד, בלי Userscripts ובלי קובץ `.user.js`:

1. התקינו את האפליקציה.
2. הגדרות → Safari → הרחבות → Grocery Compare → הפעילו, ואשרו את אתרי הרשתות.
3. פתחו את Grocery Compare ב-Safari ולחצו **מלא עגלה**.

## בנייה מקומית / CI

```bash
cd ios
xcodegen generate
xcodebuild build -scheme GroceryCompare -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO
```

GitHub Actions מריץ את אותה בדיקה ב־`.github/workflows/ios-build.yml`.
