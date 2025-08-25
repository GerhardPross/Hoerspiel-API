# 🎧 Hörspiel API  

Die **Hörspiel API** dient zur **automatisierten Sortierung und Strukturierung von Hörspielen**.  
Sie nimmt unsortierte JSON-Daten (Serien- und/oder Hörspieldaten) entgegen und verarbeitet diese zu einer klaren, einheitlichen Struktur.  

Das Ergebnis:  
- geordnete Hörspiele mit **Serienzugehörigkeit**  
- automatisch gesetzte **Kapitel**  
- passende **Tags** und **Beschreibungen**  
- optimiert für die **Kunden-App**  

---

## 🚀 Funktionen  

- 📂 **Erkennung und Gruppierung** von Hörspielen nach Serien  
- ⏩ **Automatisches Setzen von Kapiteln**  
- 🏷️ **Generierung von Tags und Beschreibungstexten**  
- 📲 **Bereitstellung der Daten** für die Kunden-App  
- 💰 **Kosten-Tracking** über die **Fenton API**  

---

## 🛠️ Technische Umsetzung  

**Backend**  
- Node.js  

**Algorithmen**  
- Levenshtein-Distanz (Erkennung ähnlicher Titel, und zur Kapitelzuordnung)

**APIs & Tools**  
- OpenAI API → Texterkennung & Beschreibungserstellung  
- Google Search API → Metadaten & Kontext  
- CRAWL4AI → Web-Crawling  
- Fenton Kunden-API → Kosten-Tracking  

---

## 📊 Workflow  

Durch die Kombination mehrerer APIs entsteht ein effizienter Workflow, der eine **Genauigkeit von ca. 95 %** bei der **Sortierung und Aufbereitung** von Hörspielen erreicht. 