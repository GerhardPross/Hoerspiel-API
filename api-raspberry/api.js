// Hier importieren wir die Module, die wir brauchen, um den Server und die API zu betreiben
const express = require("express");
const cors = require("cors");
const OpenAI = require("openai");
const { get: lev } = require("fast-levenshtein");
const axios = require('axios');
require("dotenv").config();

// Check, ob der API-Schlüssel vorhanden ist, sonst stoppen wir das Programm
if (!process.env.KEY) {
  console.error("Fenton-Schlüssel fehlt!");
  process.exit(1);
}

// Port festlegen, auf dem unser Server laufen soll
const port = process.env.PORT || 3000;
const app = express();

// Hier richten wir die Middleware ein, um Anfragen zu verarbeiten
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cors({ origin: /^http:\/\/localhost(:\d+)?$/ }));
app.options("*", cors());

// OpenAI-API initialisieren mit unserem API-Schlüssel
const openai = new OpenAI({
  apiKey: process.env.KEY,
  baseURL: 'https://api.fenton.ai/v1/responses'
});

// Router für Serien erstellen
const serienRouter = express.Router();

// Route zum Hinzufügen eines neuen Hörspiels
serienRouter.post("/neuesHoerspiel", async (req, res) => {
  try {
    const { hoerspiel, serien } = req.body;
    const serienNeu = await hoerspielZuordnung(hoerspiel, serien);
    const kapitel = await kapitelMarker(hoerspiel);
    const ergebnis = await serienTagging(hoerspiel);
    await gptAbfrage(hoerspiel, serienNeu, ergebnis, kapitel, res);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Route zum Markieren von Kapiteln in einem Hörspiel
serienRouter.post("/kapitelMarker", async (req, res) => {
  try {
    const { hoerspiel } = req.body;
    const kapitel = await kapitelMarker(hoerspiel);
    return res.status(200).json({ kapitel });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Route für das Tagging von Serien
serienRouter.post("/tagging", async (req, res) => {
  try {
    const { hoerspiel } = req.body;
    const ergebnis = await serienTagging(hoerspiel);
    await gptAbfrage(hoerspiel, null, ergebnis, null, res);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Den Router für Anfragen an /serien verwenden
app.use("/serien", serienRouter);

// Funktion, um Strings zu bereinigen, damit wir sie besser vergleichen können
const clean = (s) =>
  (s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w]/g, "");

// Funktion, um die Ähnlichkeit zwischen zwei Strings zu berechnen
const sim = (a, b) => {
  if (!a || !b) return 0;
  return 1 - lev(a, b) / Math.max(a.length, b.length);
};

// Funktion, um eine Serie basierend auf einem Hörspiel zu bewerten
const scoreSerie = (serie, hoerspiel) => {
  const serienTitelClean = clean(serie.serienTitel);
  const serienUntertitelClean = clean(serie.untertitel);

  // Originaltitel mit Serientitel und Untertitel vergleichen
  const titelSerienTitelScore = sim(clean(hoerspiel.originaltitel), serienTitelClean);
  let titelUntertitelScore = null;
  if (serie.untertitel !== "") titelUntertitelScore = sim(clean(hoerspiel.originaltitel), serienUntertitelClean);

  // Originalartist mit Serientitel und Untertitel vergleichen
  const artistSerienTitelScore = sim(clean(hoerspiel.originalArtist), serienTitelClean);
  let artistUntertitelScore = null;
  if (serie.untertitel !== "") artistUntertitelScore = sim(clean(hoerspiel.originalArtist), serienUntertitelClean);

  // Alle Tracknamen mit Serientitel und Untertitel vergleichen
  const trackScores = hoerspiel.tracks?.map(track => {
    const trackNameClean = clean(track.trackName);
    const trackSerienTitelScore = sim(trackNameClean, serienTitelClean);
    let trackUntertitelScore = null;
    if (serie.untertitel !== "") trackUntertitelScore = sim(trackNameClean, serienUntertitelClean);
    return { trackSerienTitelScore, trackUntertitelScore };
  }) || [];

  // Verlag vergleichen
  const verlagScore = sim(
    clean(hoerspiel.originalVerlag),
    clean(serie.hoerspiele?.[0]?.originalVerlag)
  );

  // Debugging-Informationen ausgeben
  console.log(`Originaltitel Vergleich: ${hoerspiel.originaltitel} - ${serie.serienTitel} (${titelSerienTitelScore}) - ${serie.untertitel} (${titelUntertitelScore})`);
  console.log(`Originalartist Vergleich: ${hoerspiel.originalArtist} - ${serie.serienTitel} (${artistSerienTitelScore}) - ${serie.untertitel} (${artistUntertitelScore})`);
  console.log(`Durchschnittlicher Tracknamen Vergleich:`, trackScores.reduce((acc, scores) => acc + (scores.trackSerienTitelScore || 0) + (scores.trackUntertitelScore || 0), 0) / (trackScores.length * 2));
  console.log(`Verlag Vergleich: ${hoerspiel.originalVerlag} - ${serie.hoerspiele?.[0]?.originalVerlag} (${verlagScore})`);

  // Alle Scores sammeln und den Durchschnitt berechnen
  const allScores = [
    titelSerienTitelScore,
    titelUntertitelScore,
    artistSerienTitelScore,
    artistUntertitelScore,
    trackScores.reduce((acc, scores) => acc + (scores.trackSerienTitelScore || 0) + (scores.trackUntertitelScore || 0), 0) / (trackScores.length * 2),
    verlagScore
  ].filter(score => score !== null);

  return allScores.reduce((acc, score) => acc + score, 0) / allScores.length;
};

// Funktion, um ein Hörspiel Serien zuzuordnen
async function hoerspielZuordnung(hoerspiel, serien) {
  try {
    if (!Array.isArray(serien) || serien.length === 0) {
      throw new Error("Serien-Array ist leer.");
    }

    const hs = hoerspiel;

    const serienNeu = serien
      .map((s) => ({ ...s, _score: scoreSerie(s, hs) }))
      .filter((s) => s._score > 0)
      .sort((a, b) => b._score - a._score)
      .slice(0, 10);

    if (serienNeu.length === 0) {
      throw new Error("Keine ähnlichen Serien gefunden.");
    }
    console.log(serienNeu);
    return serienNeu;
  } catch (err) {
    console.error("Zuordnung:", err.message);
    throw err;
  }
}

// Funktion, um Kapitel in einem Hörspiel zu markieren
async function kapitelMarker(hoerspiel) {
  if (!hoerspiel.tracks?.length) return [];

  const marker = [];

  if (hoerspiel.tracks.length === 1) {
    return null;
  }

  const trackNamen = hoerspiel.tracks.map(tr => clean(tr.trackName));
  let prev = trackNamen[0];

  for (let i = 1; i < trackNamen.length; i++) {
    const curr = trackNamen[i];
    const isNew = sim(prev, curr) < 0.8;
    if (isNew) {
      marker.push({ trackNummer: hoerspiel.tracks[i].trackNummer, kapitel: true, kapitelName: hoerspiel.tracks[i].trackName });
    }
    prev = curr;
  }
  console.log(marker);
  return marker;
}

// Hier definieren wir eine Liste von Mustern, die in URLs nicht erlaubt sind
const verboteneMuster = [
  /youtube\.(com|de)/i,
  /spotify\.com/i,
  /amazon\.(com|de)/i,
  /ebay\.(com|de)/i,
  /soundcloud\.com/i,
  /deezer\.com/i,
  /apple\.com/i,
  /itunes\.apple\.com/i,
  /music\.apple\.com/i,
  /music\.amazon\.com/i,
  /tonies\.(de|com|at|ch|eu|fr|it)/i,
  /audioteka\.(de|com|at|ch|eu|fr|it)/i,
  /hoerspiellanzeigen\.de/i,
];

/**
 * Diese Funktion holt Google-Ergebnisse und filtert nur die erlaubten Links heraus.
 * @param {object} hoerspiel
 * @returns {Promise<string[]>} Array mit erlaubten Links
 */
async function serienTagging(hoerspiel) {
  const query = `${hoerspiel.originaltitel}`;

  // Funktion, um eine Google-Suche durchzuführen
  const googleSearch = async (q) => {
    try {
      const { data } = await axios.get(
        'https://customsearch.googleapis.com/customsearch/v1',
        {
          params: {
            key: process.env.GOOGLEKEY,
            cx: process.env.GOOGLESEARCHENGINEID,
            q,
            gl: 'de',
            lr: 'lang_de',
            hl: 'de',
            num: 10
          }
        }
      );
      return data.items ?? [];
    } catch (err) {
      console.error('Fehler bei der Google-Suche:', err.message);
      return [];
    }
  };

  // 1. Ergebnisse holen
  const items = await googleSearch(query);

  // 2. Nur die Links herausziehen und unerwünschte Domains filtern
  const links = items
    .map((it) => it.link)          // nur die URL
    .filter(Boolean)               // falsche / leere entfernen
    .filter((url) =>               // verbotene Domains sperren
      !verboteneMuster.some((rx) => rx.test(url))
    );

  console.log('Gefundene Links:', links);

  const ergebnisse = [];

  for (const link of links) {
    console.log(link);
    try {
      const response = await axios.post(
        'https://klaas.starkgroup.de/api/v1/crawl',
        {
          link: link,
          excluded_tags: ["nav", "navbar", "footer", "header", "aside"],
          ignore_links: true,
          threshold: 0.48,
        },
      );
      ergebnisse.push(response.data);

    } catch (error) {
      console.error('Fehler beim Crawlen der URL:', link, error.message);
      if (error.response?.data) {
        console.error('Serverantwort:', error.response.data);
      }
    }
  }

  const bereinigteErgebnisse = ergebnisse.map(ergebnis => {
    return {
      ...ergebnis,
      content: ergebnis.content.replace(/!\[.*?\]\(.*?\)/g, '')
    };
  });

  return bereinigteErgebnisse;
}

// Funktion, um die GPT-API abzufragen
async function gptAbfrage(hoerspiel, serienNeu, ergebnis, kapitel, res) {

  const tags = ["Im Krankenhaus", "Aufwachsen", "Antike", "Pferde", "Hunde", "Liebe und Drama", "Zeitreise", "Südamerika", "Superhelden", "Haustiere", "Wissenswert", "Afrika", "Action", "Polizei",
    "Zauberei", "Wilde Tiere", "1001 Nacht", "Berufe", "Mein Körper", "Asien", "Sommer", "Weltraum", "Gruseliges", "Freunde", "Hexen", "Reise", "Schule und Kita", "Unter dem Meer", "Gute Nacht",
    "Spione und Genten", "Gut gegen Böse", "Sprachen lernen", "Räuber und Verbrecher", "Heldinnen", "Märchen und Sagen", "Sport", "Natur", "Katzen", "Detektive", "Musik", "Ritter und Wikinger",
    "Wilder Westen", "Piraten", "Feuerwehr", "Geschichte", "Alltag", "Frühling", "Urzeit und Saurier", "Herbst", "Magische Wesen", "Nordamerika", "Mitmachen", "Einhörner", "Magische Welten",
    "Fußball", "Baustelle", "Bauernhof", "Winter", "Prinzessin", "Drachen", "Ozeanien", "Europa", "Sonstiges"
  ];

  const top3Serien = serienNeu.slice(0, 3);
  

  try {
    if (!res || typeof res.status !== "function") {
      throw new Error("Response-Objekt fehlt!");
    }

    if (serienNeu && hoerspiel && kapitel && ergebnis) {
      const req = {
        model: "gpt-4.1-mini",
        messages: [
          {
            role: "system",
            content: `
              Der Assistent erhält vom User ein JSON mit einem Hörspiel und einem Array von Serien.
              Der User möchte das Hörspiel zu einer Serie zuordnen und mit weiteren Informationen versehen.

              ${JSON.stringify(hoerspiel)}

              Der Assisttent erhält des weiteren von dem User ein JSON mit Serien die er abgleichen soll.
              Der Assistent gleicht ausschließlich das Hörspiel mit den gegebenen Serien ab und nicht die Serien die am Hörspiel hängen.
              
              ${JSON.stringify(top3Serien)}

              Der Assistent nutz folgende kriterien um die richtige Serie auszuwählen:

              - Der Assistent soll sowohl den Original Titel des Hörspiels als auch den Original Titel der Serie vergleichen.
              - Der Assistent soll sowohl den Original Artist des Hörspiels als auch den Original Artist der Serie vergleichen.
              - Der Assistent soll sowohl den Original Verlag des Hörspiels als auch den Original Verlag der Serie vergleichen.
              - Der Assistent soll sowohl die kapitel des Hörspiels als auch die kapitel der Serie vergleichen.

              Mit diesen Kriterien soll der Assistent die richtige Serie auswählen, und diese dem Hörspiel zuordnen.
              
              der Assistent erhält folgendes JSON mit Informationen ( Beschreibung und Tags ) über das Hörspiel.
              
              ${JSON.stringify(ergebnis)}

              Diese Informationen soll der Assistent dem endergebnis an der dafür vorgesehenen stelle des JSON objekts hinzufügen.

              --> Der User benötigt die vollständige ungekürzte Beschreibung des Hörspiels und die passenden Tags. 

              Der Assistent soll die Tags aus der folgenden Auswahl auswählen, 
              die auf das Hörspiel und die Serie passenden Tags sollen gewählt werden.
             
              Es dürfen weder neue Tags erfunden werden noch die folgenden Tags aus welchen gründen auch immer verändert werden: 

              ${tags}

              Der Assistent stellt sicher, dass nur aus diesen Tags ausgewählt wird, und keine anderen Tags vergeben werden.
  
              Desweiteren bekommt der Assistent hier noch ein array mit kapiteln.
              
              ${JSON.stringify(kapitel)}
              
              Diese kapitel informationen muss der Assistent in den tracks mit kapitelName, kapitel und dem bool zurück geben.
              Alles was der Assistent verarbeitet hat wird in einem JSON mit dem hier vorgegebenen format zurück gegeben.
              
              hoerspiel: {
                id: "",
                bereinigterTitel: "",
                beschreibung: "beschreibung des hörspiels hier rein"
                folgenNr: ,
                tags: [
                    '...',
                    '...'
                  ],
                  tracks: [
                    {
                      trackNummer: ,
                      kapitel: ,
                      kapitelName: ,
                    }
                  ]
                },
                serie: {      
                  id: "",
                }
              }
            }`
          },
          { role: "user", content: JSON.stringify({ hoerspiel, top3Serien }) },
        ],
      };
      console.log(req);
      const response = await openai.chat.completions.create(req);
      const completion = response.choices[0].message.content;
      console.log(completion);
      try {
        const parsedCompletion = JSON.parse(completion);
        if (!parsedCompletion.hoerspiel || 
            !parsedCompletion.hoerspiel.tags || 
            !parsedCompletion.hoerspiel.beschreibung || 
            parsedCompletion.hoerspiel.tags.length === 0 || 
            parsedCompletion.hoerspiel.beschreibung.length === 0) {
          return res.status(400).json({ error: "Ungültige Anfrage: Keine Tags oder Beschreibung gefunden." });
        }
        res.status(200).json({ message: parsedCompletion, serienNeu });
      } catch (parseError) {
        console.error("Fehler beim Parsen der Completion:", parseError);
        return res.status(500).json({ error: "Ungültiges Antwortformat von GPT" });
      }
    } else if (hoerspiel && ergebnis) {
      const response = await openai.chat.completions.create({
        model: "gpt-4.1-mini",
        messages: [
          {
            role: "system",
            content: `
              Dies sind Informationen zum Hörspiel ${hoerspiel.originaltitel}
              
              ${JSON.stringify(ergebnis)}

              --> Ich benötige die vollständige ungekürzte Beschreibung des Hörspiels und die passenden Tags. 

              Die Tags sind dafür da, das Hörspiel ${hoerspiel.originaltitel} wie auch die Serie ${hoerspiel.originalArtist} 
              zusammen zu fassen. Die auf das Hörspiel und die Serie passenden Tags sollen gewählt werden aus der folgenden Auswahl, 
              neue Tags dürfen nicht erfunden werden und die folgenden Tags dürfen aus keinem Grund verändert werden: 

              ${tags}

              Stelle sicher, dass du nur aus diesen Tags auswählst und keine anderen Tags vergibst.

              Gib mir ein json zurück mit dem Inhalt: 

              tags: ['...', '...'],
              Beschreibung: ''

              Ohne Kommentare oder ähnliches, nur die Datenstruktur wie oben beschrieben.
              `
          },
          { role: "user", content: JSON.stringify({ hoerspiel, ergebnis }) },
        ],
      });
      const completion = response.choices[0].message.content;
      console.log(completion);
      try {
        const parsedCompletion = JSON.parse(completion);
        if (!parsedCompletion.tags || parsedCompletion.tags.length === 0 || !parsedCompletion.Beschreibung || parsedCompletion.Beschreibung.length === 0) {
          return res.status(400).json({ error: "Ungültige Anfrage: Keine Tags oder Beschreibung gefunden." });
        }
        res.status(200).json({ message: parsedCompletion, serienNeu });
      } catch (parseError) {
        console.error("Fehler beim Parsen der Completion:", parseError);
        return res.status(500).json({ error: "Ungültiges Antwortformat von GPT" });
      }
    }
  } catch (err) {
    console.error("Fehler bei der GPT-Abfrage:", err.message);
    return res.status(500).json({ error: err.message });
  }
}

// Jetzt starten wir den Server und geben eine Meldung aus, dass er läuft
app.listen(port, () => {
  console.log("Server läuft auf Port " + port);
});
