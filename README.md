# Gelfiguurcheck

Kijkt een figuur met gels of blots na voordat je hem inlevert: is de foto te krap uitgesneden, zijn banden verzadigd, en ontbreken er maten of laannamen?

*English: checks a gel or blot figure for over-cropping, saturated bands and missing labels. Use the English button at the top right.*

<!-- screenshots:start -->
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.png"><img src="docs/screenshots/overview.png" alt="Het voorbeeld in Gelfiguurcheck" width="1200"></picture>
<!-- screenshots:end -->

## Gebruiken

1. Download `Gel-Blot-Figure-Checker.html` bij [Releases](../../releases/latest).
2. Dubbelklik op het bestand. Het opent in je browser.
3. Sleep je figuur in het venster, of plak hem met Ctrl+V. PNG, JPEG, WebP en TIFF werken, ook 16 bit.

Installeren is niet nodig. Op het startscherm staat een verzonnen voorbeeld.

## Wat het nakijkt

| Onderdeel | Opmerking als | Richtlijn |
| --- | --- | --- |
| Uitsnede | er boven of onder de band minder dan zes bandhoogtes ruimte is, of de rand door een band loopt | [Heredity](https://www.nature.com/documents/hdy-gta.pdf); [Kroon et al. 2022](https://doi.org/10.1371/journal.pbio.3001783) noemen 5 tot 6 |
| Verzadiging | een groot deel van een band precies dezelfde uiterste waarde heeft | [ASBMB](https://www.asbmb.org/journals/author-resources/collecting-and-presenting-data) |
| Achtergrond | meer dan de helft zuiver wit of zuiver zwart is | [Kroon et al. 2022](https://doi.org/10.1371/journal.pbio.3001783) |
| Maten | er naast de foto op minder dan twee hoogtes tekst staat | [Kroon et al. 2022](https://doi.org/10.1371/journal.pbio.3001783), [JCB](https://rupress.org/jcb/pages/fig-vid-guidelines) |
| Namen | er geen tekst bij de lanen of naast de band staat | [Nature](https://research-figure-guide.nature.com/figures/image-integrity) |
| Bestand | de figuur op de gekozen breedte onder 300 dpi komt, of een JPEG is | [JCB](https://rupress.org/jcb/pages/fig-vid-guidelines) |

De tool vindt de foto's zelf. Klopt een kader niet, dan sleep je aan de hoeken, haal je het weg of teken je een nieuw. Klik op een andere band als de ruimte vanaf die band gemeten moet worden. Een opmerking die niet klopt zet je op *Toch in orde*.

Onderaan staan vragen die een programma niet kan beantwoorden, zoals of de ladingscontrole van dezelfde blot komt. Je kunt een rapport opslaan, en de figuur met de markeringen erop.

## Internet en updates

Je figuur blijft op je eigen computer. Zodra je een bestand opent, blokkeert de browser elke verbinding. Het programma kijkt hoogstens één keer per dag bij GitHub of er een nieuwe versie is; uitzetten kan bij *Uitleg*. Met *Bijwerken* vervangt het zichzelf in Chrome en Edge. In andere browsers download je zo het nieuwe bestand.

## Waar je op moet letten

- Het programma leest de teksten niet. Het ziet dat er iets staat, en laat met blauwe streepjes zien wat is meegeteld. Een titel boven de foto kan dus voor laannamen worden aangezien.
- De grens van zes bandhoogtes is de norm van een tijdschrift. Je opleiding kan een andere hebben. De richtlijn zegt *band widths*; het programma meet de dikte van de band in de looprichting, op een kwart van de piek. Die uitleg en dat meetpunt zijn een eigen keuze.
- Dat een band in de figuur verzadigd is, zegt niet of dat door de camera komt of door het contrast. Controleer dat in het originele bestand.
- Ook grafieken en microscoopfoto's in dezelfde figuur kunnen als paneel worden gevonden. Haal ze weg, of klik bij een paneel op *Alleen deze*.
- Een blot met een witte achtergrond en zonder kader wordt niet vanzelf gevonden. Teken dan zelf een kader.
- Geplakte lanen, verdubbelde banden en andere bewerkingen worden niet opgespoord.
- Bedoeld voor studie en verslagen, niet als bewijs dat een figuur klopt of is gemanipuleerd.

## Waarop het is getest

- Verzonnen blots waarvan de maten, de ruimte en de verzadiging bekend zijn.
- 99 figuren uit open artikelen (eLife en PLOS Biology), opgehaald uit [PMC](https://pmc.ncbi.nlm.nih.gov/tools/openftlist/). Bij een deel is het resultaat met het oog bekeken: de meeste blots en banden werden goed gevonden, vage vegen en ruisige gels minder goed. Er is geen foutpercentage berekend, en verzadiging is niet vergeleken met de originele opnamen.
- Chromium. Niet getest: Firefox, Safari, en bestanden rechtstreeks uit een imager.

## Voor ontwikkelaars

Een browserprogramma in JavaScript, omdat het zo zonder installatie werkt en de figuur het apparaat niet verlaat. Er zijn geen dependencies. `calc.js` bevat de beeldanalyse, `app.js` de interface, `text.js` de teksten en `example.js` het verzonnen voorbeeld. `tiff.js` komt uit [microscope-figure-maker](https://github.com/svgbml/microscope-figure-maker). De bestanden die met `kit` beginnen zijn in elke tool uit [tool-starter](https://github.com/svgbml/tool-starter) hetzelfde.

```
node --test         # tests
node build.js       # maakt dist/Gel-Blot-Figure-Checker.html
node look.js        # maakt schermafbeeldingen (heeft Playwright nodig)
node look-use.js    # bedient het programma zoals een gebruiker (heeft Playwright nodig)
```

Nieuwe versie uitbrengen: verhoog `version` in `tool.js`, schrijf in `release-notes.md` wat er nieuw is en start bij *Actions* de workflow *Release*. Die maakt de release en zet het programma op de branch `program`, waar de updater kijkt.
