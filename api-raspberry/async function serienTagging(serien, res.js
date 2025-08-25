async function serienTagging(serien, res) {


    // Prüfen, ob die `hoerspiele`-Liste existiert und Elemente enthält
    if (serien.hoerspiele && serien.hoerspiele.length > 0) {
      serien.hoerspiele.forEach(hoerspiel => {
        if (hoerspiel.originaltitel &&
          hoerspiel.originalArtist &&
          hoerspiel.originalVerlag) {
          console.log("Passt!");
        } else {
          console.log("Ein Hörspiel ist unvollständig!");
        }
      });
    } else {
      console.log("Keine Hörspiele gefunden.");
    }
  
    try {
      // OpenAI API-Aufruf
      const response = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system", content: `Das GPT erhält vom User ein JSON in folgendem Format:
                  {
                    "serien": {
                      "serienTitel": "TITEL",
                      "untertitel": "UNTERTITEL",
                      "alterVon": INT,
                      "alterBis": INT,
                      "sprache": "ISO639 Languagecode",
                      "beschreibung": "BESCHREIBUNG",
                      "hoerspiele": [{
                        "hoerspielTitel": "TITEL",
                        "originaltitel": "ORIGINALTITEL",
                        "bild": "URL",
                        "originalArtist": "ORIGINALARTIST",
                        "originalVerlag": "ORIGINALVERLAG",
                        "folgenNr.": INT
                      },
                      {
                        "titel": "TITEL",
                        "originaltitel": "ORIGINALTITEL",
                        "bild": "URL",
                        "originalArtist": "ORIGINALARTIST",
                        "originalVerlag": "ORIGINALVERLAG",
                        "folgenNr.": INT
                      }],
                      "verwandteSerien": [
                        {
                          "serienTitel": "SERIENTITEL",
                          "unterTitel": "UNTERTITEL",
                          "id": "STRING"
                        }]
            "tags": [
                        { "String"}]
                    }
                  }
      
      Das GPT verarbeitet die Informationen wie folgt:
  
                  Das GPT nimmt die ihm gegebenen Informationen und sucht die zu dem Hörspiel passende Serie.   
      
       Das GPT gibt folgendes JSON mit den nötigen Änderungen zurück:
  
                  {
                    "serien": {
                      "serienTitel": "TITEL",
                      "untertitel": "UNTERTITEL",
  
                    }
                  }
                    ` },
          { role: "user", content: JSON.stringify(serien) }
        ],
      });
  
      const completion = response.choices[0].message.content;
      console.log(completion);
  
      // Senden der OpenAI-Antwort als Antwort an den Client
      res.status(200).json({ message: completion });
    } catch (error) {
      console.error("Error with OpenAI API:", error);
      res.status(500).json({ error: "Failed to process OpenAI request." });
    }
  };