# मुक्त संवाद — GitHub Pages वेबसाइट

इस फ़ोल्डर में वेबसाइट की फाइलें, PDF.js की स्थानीय लाइब्रेरी (`vendor` फ़ोल्डर) और 5 दिसंबर 2026 का अखबार PDF शामिल है।

## GitHub पर प्रकाशित करना
1. GitHub में अपने `mukt-sanvad` repository को खोलें।
2. **Add file → Upload files** चुनें।
3. इस फ़ोल्डर के अंदर की सभी चीजें अपलोड करें: `index.html`, `style.css`, `app.js`, `vendor` और `pdf` फ़ोल्डर। `README_HI.md` भी रख सकते हैं।
4. **Commit changes** दबाएँ।
5. Repository में **Settings → Pages** खोलें।
6. **Deploy from a branch** चुनें; Branch `main`, folder `/(root)` रखें और Save करें।
7. कुछ मिनट बाद GitHub Pages का URL वहीं दिखाई देगा।

## नई PDF लगाने का तरीका
नई PDF को `pdf/newspaper.pdf` नाम दें और repository में पुरानी फाइल को नई फाइल से बदलें। फिर Commit changes करें।

## ध्यान दें
PDF.js की लाइब्रेरी वेबसाइट के `vendor` फ़ोल्डर से लोड होती है; इसे अलग CDN से डाउनलोड करने की जरूरत नहीं है। PDF देखने के लिए इंटरनेट कनेक्शन जरूरी है। यह स्थिर GitHub Pages साइट है; इसमें स्वतः PDF अपलोड करने वाला एडमिन पैनल नहीं है।
