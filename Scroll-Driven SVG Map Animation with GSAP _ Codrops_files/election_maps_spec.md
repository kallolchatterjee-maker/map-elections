# Election print maps and scroll web map: build spec

Version 1, 29 December 2026. Source of counts and names: `UP_Metadata_25thDec26.xlsx`.

## 1. Goal

1. **Phase 1:** fresh, large-format vector PDFs showing Vidhan Sabha, Party Zila and Party Zone boundaries, coloured by the 2022 result.
2. **Phase 2:** a scroll-driven web map built from the same data.

The Jan Ashirwad Yatra PDF is a **style reference only**. Leave out its routes, events, day plan and distances.

## 2. Scope

The request is for all election states. The metadata received so far covers **Uttar Pradesh only**, so build UP first and reuse the pipeline.

| State | Expected polls (dates not announced as of 29 Dec 2026) | Metadata |
|---|---|---|
| Uttar Pradesh | Early 2027 | Received |
| Punjab, Uttarakhand, Goa, Manipur | Early 2027 | Pending |
| Gujarat, Himachal Pradesh | Late 2027 | Pending; confirm if in scope |

## 3. Inputs

| Input | Status |
|---|---|
| AC metadata (number, name, zila, district, Lok Sabha, zone) | Received, 403 rows |
| Shapefiles / GeoJSON: state, AC, national highways | Available with team; check AC count and join key |
| 2022 AC-wise results (winner, party, votes, margin) | `UP_2022_AC_Wise_Result.xlsx`; not checked for this spec |
| Official Party Zila and Zone boundaries | To be confirmed |
| Hindi names for AC and zila | Not in the workbook |

## 4. Deliverables

- One state map of UP: 403 ACs, zila and zone boundaries.
- Six zone maps: Paschim, Braj, Awadh, Kanpur, Gorakhpur, Kashi.
- A metadata panel or companion sheet on each, listing AC number and name by zila.

## 5. Map design

**Layers, bottom to top:** result fill, AC boundary (thin), zila boundary (medium), zone boundary (heavy), AC numbers and labels. National highways are optional and off by default.

**Result colour:** hue shows the 2022 winning party; shade shows the winning margin as a share of valid votes.

| Margin | Shade |
|---|---|
| Under 5 points | Lightest |
| 5 to under 10 | Light |
| 10 to under 20 | Medium |
| 20 and above | Dark |

Use one fixed party palette across all maps and states. State in the legend that these are 2022 general election results, not later by-election results.

**Layout for print**

- Keep the header to one slim line (zone name and "2022 result"). The map takes most of the sheet.
- Draft size A0; confirm with the printer. Put long AC lists on a second sheet if labels would fall below a readable size.
- Inset dense city areas (Lucknow, Kanpur, Agra, Ghaziabad and similar).
- Show neighbouring zones in grey.

**Export:** vector PDF with embedded fonts. Use a Devanagari font with correct shaping, such as Noto Sans Devanagari. Check for missing-glyph boxes: the reference PDF shows them in place of arrows on pages 4 and 6.

## 6. Build pipeline

1. Read the workbook and join to AC polygons on **AC No**, not on name.
2. Join 2022 results on AC No.
3. Repair geometries and reproject to a projected CRS.
4. Dissolve ACs by `Zila` and by `Zone` to derive boundaries. This assumes no AC is split between two zilas.
5. Render SVG/PDF per zone from one script, so other states need only new inputs and a config.

**Checks:** 403 unique AC numbers; every polygon matched once; zone AC totals match section 8; no slivers in dissolved boundaries.

## 7. Phase 2: scroll web map

Reference: [Scroll-Driven SVG Map Animation with GSAP (Codrops)](https://tympanus.net/Tutorials/ScrollMap/)

- Pinned SVG map; GSAP ScrollTrigger moves the view as the reader scrolls.
- Sequence: UP overview, then each zone, then its zilas, then the AC list and 2022 results.
- Hover or tap an AC for number, name, zila, zone and result.
- Simplify geometry for web; test on mobile.
- Start after the PDFs are shared.

## 8. Metadata counts (UP)

| Zone | Hindi | Vidhan Sabha | Party Zila | Admin districts | Lok Sabha seats touched |
|---|---|---|---|---|---|
| Paschim | पश्चिम | 71 | 19 | 14 | 15 |
| Braj | ब्रज | 65 | 19 | 12 | 14 |
| Awadh | अवध | 82 | 15 | 13 | 18 |
| Kanpur | कानपुर-बुन्देलखण्ड | 52 | 17 | 14 | 12 |
| Gorakhpur | गोरखपुर | 62 | 12 | 10 | 13 |
| Kashi | काशी | 71 | 16 | 12 | 15 |
| **Total** |  | 403 | 98 | 75 | 80 |

Lok Sabha seats can cross zones, so that column does not add up to the total.

## 9. Open points

- Confirm Party Zila and Zone boundaries, especially Mahanagar units (does any cut through an AC?).
- Confirm the label language (English, Hindi or both). Hindi needs a verified name list.
- Confirm spellings before print: the workbook has both "Jila" and "Zila", plus "Unnav", "Aazamgarh", "Shahjahapur", "Bulandashahar" and "Muradabad".
- Confirm print size and which other states come next.

## 10. Vidhan Sabha list, zone and zila wise


### Paschim (पश्चिम): 71 Vidhan Sabha, 19 Party Zila

| Party Zila | Count | Vidhan Sabha (number and name) |
|---|---|---|
| Saharanpur Jila | 5 | 1 Behat, 2 Nakur, 5 Deoband, 6 Rampur Maniharan, 7 Gangoh |
| Saharanpur Mahanagar | 2 | 3 Saharanpur Nagar, 4 Saharanpur |
| Shamli | 3 | 8 Kairana, 9 Thana Bhawan, 10 Shamli |
| Muzaffarnagar | 6 | 11 Budhana, 12 Charthawal, 13 Purqazi, 14 Muzaffar Nagar, 15 Khatauli, 16 Meerapur |
| Bijnor | 8 | 17 Najibabad, 18 Nagina, 19 Barhapur, 20 Dhampur, 21 Nehtaur, 22 Bijnor, 23 Chandpur, 24 Noorpur |
| Muradabad Jila | 4 | 25 Kanth, 26 Thakurdwara, 29 Kundarki, 30 Bilari |
| Muradabad Mahanagar | 2 | 27 Moradabad Rural, 28 Moradabad Nagar |
| Sambhal | 4 | 31 Chandausi, 32 Asmoli, 33 Sambhal, 111 Gunnaur |
| Rampur | 5 | 34 Suar, 35 Chamraua, 36 Bilaspur, 37 Rampur, 38 Milak |
| Amroha | 4 | 39 Dhanaura, 40 Naugawan Sadat, 41 Amroha, 42 Hasanpur |
| Meerut Zila | 4 | 43 Siwalkhas, 44 Sardhana, 45 Hastinapur, 46 Kithore |
| Meerut Mahanagar | 3 | 47 Meerut Cantt., 48 Meerut, 49 Meerut South |
| Baghpat | 3 | 50 Chhaprauli, 51 Baraut, 52 Baghpat |
| Ghaziabad Zila | 2 | 53 Loni, 57 Modi Nagar |
| Ghaziabad Mahanagar | 3 | 54 Muradnagar, 55 Sahibabad, 56 Ghaziabad |
| Hapur | 3 | 58 Dholana, 59 Hapur, 60 Garhmukteshwar |
| Noida Mahanagar | 1 | 61 Noida |
| Gautambudh Nagar | 2 | 62 Dadri, 63 Jewar |
| Bulandashahar | 7 | 64 Sikandrabad, 65 Bulandshahr, 66 Syana, 67 Anupshahr, 68 Debai, 69 Shikarpur, 70 Khurja |

### Braj (ब्रज): 65 Vidhan Sabha, 19 Party Zila

| Party Zila | Count | Vidhan Sabha (number and name) |
|---|---|---|
| Aligarh Jila | 5 | 71 Khair, 72 Barauli, 73 Atrauli, 74 Chharra, 77 Iglas |
| Aligarh Mahanagar | 2 | 75 Koil, 76 Aligarh |
| Hathras | 3 | 78 Hathras, 79 Sadabad, 80 Sikandra Rao |
| Mathura Jila | 3 | 81 Chhata, 82 Mant, 85 Baldev |
| Mathura Mahanagar | 2 | 83 Goverdhan, 84 Mathura |
| Agra Mahanagar | 4 | 86 Etmadpur, 87 Agra Cantt., 88 Agra South, 89 Agra North |
| Agra Jila | 5 | 90 Agra Rural, 91 Fatehpur Sikri, 92 Kheragarh, 93 Fatehabad, 94 Bah |
| Firozabad Jila | 3 | 95 Tundla, 96 Jasrana, 99 Sirsaganj |
| Firozabad Mahanagar | 2 | 97 Firozabad, 98 Shikohabad |
| Kasganj | 3 | 100 Kasganj, 101 Amanpur, 102 Patiyali |
| Etah | 4 | 103 Aliganj, 104 Etah, 105 Marhara, 106 Jalesar |
| Mainpuri | 4 | 107 Mainpuri, 108 Bhongaon, 109 Kishani, 110 Karhal |
| Budaun | 6 | 112 Bisauli, 113 Sahaswan, 114 Bilsi, 115 Badaun, 116 Shekhupur, 117 Dataganj |
| Bareilly Jila | 4 | 118 Baheri, 119 Meerganj, 120 Bhojipura, 121 Nawabganj |
| Aonla | 3 | 122 Faridpur, 123 Bithari Chainpur, 126 Aonla |
| Bareilly Mahanagar | 2 | 124 Bareilly, 125 Bareilly Cantt. |
| Pilibhit | 4 | 127 Pilibhit, 128 Barkhera, 129 Puranpur, 130 Bisalpur |
| Shahjahapur Jila | 4 | 131 Katra, 132 Jalalabad, 133 Tilhar, 134 Powayan |
| Shahjahapur Mahanagar | 2 | 135 Shahjahanpur, 136 Dadraul |

### Awadh (अवध): 82 Vidhan Sabha, 15 Party Zila

| Party Zila | Count | Vidhan Sabha (number and name) |
|---|---|---|
| Lakhimpur Khiri | 8 | 137 PALIA, 138 NIGHASAN, 139 GOLA GOKRANNATH, 140 SRI NAGAR, 141 DHAURAHRA, 142 LAKHIMPUR, 143 KASTA, 144 MOHAMMDI |
| Sitapur | 9 | 145 Maholi, 146 Sitapur, 147 Hargaon, 148 Laharpur, 149 Biswan, 150 Sevata, 151 Mahmoodabad, 152 Sidhauli, 153 Misrikh |
| Hardoi | 8 | 154 Sawaijpur, 155 Shahabad, 156 Hardoi, 157 Gopamau, 158 Sandi, 159 Bilgram-Mallanwan, 160 Balamau, 161 Sandila |
| Unnav | 6 | 162 Bangermau, 163 Safipur, 164 Mohan, 165 Unnao, 166 Bhagwantnagar, 167 Purwa |
| Lucknow Jila | 3 | 168 Malihabad, 169 Bakshi Kaa Talab, 176 Mohanlalganj |
| Lucknow Mahanagar | 6 | 170 Sarojini Nagar, 171 Lucknow West, 172 Lucknow North, 173 Lucknow East, 174 Lucknow Central, 175 LUCKNOW CANTT. |
| Raebareli | 6 | 177 Bachhrawan, 179 Harchandpur, 180 Rae Bareli, 181 Salon, 182 Sareni, 183 Unchahar |
| Barabanki | 6 | 266 Kursi, 267 Ram Nagar, 268 Barabanki, 269 Zaidpur, 270 Dariyabad, 272 Haidergarh |
| Ayodhya Jila | 4 | 271 Rudauli, 273 Milkipur, 274 Bikapur, 276 Goshainganj |
| Ayodhya Mahanagar | 1 | 275 Ayodhya |
| Ambedkar Nagar | 5 | 277 Katehari, 278 Tanda, 279 Alapur, 280 Jalalpur, 281 Akbarpur |
| Bahraich | 7 | 282 BALHA, 283 Nanpara, 284 Matera, 285 Mahasi, 286 Bahraich, 287 Payagpur, 288 Kaiserganj |
| Shravasti | 2 | 289 Bhinga, 290 Shrawasti |
| Balrampur | 4 | 291 Tulsipur, 292 Gainsari, 293 Utraula, 294 Balrampur |
| Gonda | 7 | 295 Mehnaun, 296 Gonda, 297 Katra Bazar, 298 Colonelganj, 299 Tarabganj, 300 Mankapur, 301 Gaura |

### Kanpur (कानपुर-बुन्देलखण्ड): 52 Vidhan Sabha, 17 Party Zila

| Party Zila | Count | Vidhan Sabha (number and name) |
|---|---|---|
| Farrukhabad | 4 | 192 Kaimganj, 193 Amritpur, 194 Farrukhabad, 195 Bhojpur |
| Kannauj | 3 | 196 Chhibramau, 197 Tirwa, 198 Kannauj |
| Etawah | 3 | 199 Jaswantnagar, 200 Etawah, 201 Bharthana |
| Auraiya | 3 | 202 Bidhuna, 203 Dibiyapur, 204 Auraiya |
| Kanpur Dehat | 4 | 205 Rasulabad, 206 Akbarpur - Raniya, 207 Sikandra, 208 Bhognipur |
| Kanpur Gramin | 3 | 209 Bilhaur, 210 Bithoor, 218 Ghatampur |
| Kanpur Uttar | 4 | 211 Kalyanpur, 212 Govindnagar, 213 Sishamau, 214 Arya Nagar |
| Kanpur Dakshin | 3 | 215 KIDWAI NAGAR, 216 Kanpur Cantt., 217 Maharajpur |
| Jalaun | 3 | 219 Madhaugarh, 220 Kalpi, 221 Orai |
| Jhansi Mahanagar | 2 | 222 Babina, 223 Jhansi Nagar |
| Jhansi Jila | 2 | 224 Mauranipur, 225 Garautha |
| Lalitpur | 2 | 226 Lalitpur, 227 Mehroni |
| Hamirpur | 2 | 228 Hamirpur, 229 Rath |
| Mahoba | 2 | 230 Mahoba, 231 Charkhari |
| Banda | 4 | 232 Tindwari, 233 Baberu, 234 Naraini, 235 Banda |
| Chitrakoot | 2 | 236 Chitrakoot, 237 Manikpur |
| Fatehpur | 6 | 238 Jahanabad, 239 Bindki, 240 Fatehpur, 241 Ayah Shah, 242 Husainganj, 243 Khaga |

### Gorakhpur (गोरखपुर): 62 Vidhan Sabha, 12 Party Zila

| Party Zila | Count | Vidhan Sabha (number and name) |
|---|---|---|
| Siddharthnagar | 5 | 302 Shohratgarh, 303 Kapilvastu, 304 Bansi, 305 Itwa, 306 Doomariyaganj |
| Basti | 5 | 307 Harraiya, 308 Kaptanganj, 309 Rudhauli, 310 Basti Sadar, 311 Mahadewa |
| Santkabir Nagar | 3 | 312 Menhdawal, 313 KHALILABAD, 314 Dhanghata |
| Maharajganj | 5 | 315 Pharenda, 316 Nautanwa, 317 Siswa, 318 Maharajganj, 319 Paniyara |
| Gorakhpur Jila | 7 | 320 Caimpiyarganj, 321 Pipraich, 324 Sahajanwa, 325 Khajani, 326 Chauri-Chaura, 327 Bansgaon, 328 Chillupar |
| Gorakhpur Mahanagar | 2 | 322 Gorakhpur Urban, 323 Gorakhpur Rural |
| Kushinagar | 7 | 329 Khadda, 330 Padrauna, 331 Tamkuhi Raj, 332 Fazilnagar, 333 Kushinagar, 334 Hata, 335 Ramkola |
| Deoria | 7 | 336 Rudrapur, 337 Deoria, 338 Pathardeva, 339 Rampur Karkhana, 340 Bhatpar Rani, 341 Salempur, 342 Barhaj |
| Lalganj | 5 | 343 Atrauliya, 348 Nizamabad, 349 Phoolpur Pawai, 350 Didarganj, 351 Lalganj |
| Aazamgarh | 5 | 344 Gopalpur, 345 Sagri, 346 Mubarakpur, 347 Azamgarh, 352 Mehnagar |
| Mau | 4 | 353 Madhuban, 354 Ghosi, 355 Muhammadabad- Gohna (SC), 356 Mau |
| Ballia | 7 | 357 Belthara Road, 358 Rasara, 359 Sikanderpur, 360 Phephana, 361 Ballia Nagar, 362 Bansdih, 363 Bairia |

### Kashi (काशी): 71 Vidhan Sabha, 16 Party Zila

| Party Zila | Count | Vidhan Sabha (number and name) |
|---|---|---|
| Amethi | 4 | 178 Tiloi, 184 Jagdishpur, 185 Gauriganj, 186 Amethi |
| Sultanpur | 5 | 187 Isauli, 188 Sultanpur, 189 Sadar, 190 Lambhua, 191 Kadipur |
| Pratapgarh | 7 | 244 Rampur Khas, 245 Babaganj, 246 Kunda, 247 Bishwavnathganj, 248 Pratapgarh, 249 Patti, 250 Raniganj |
| Kaushambi | 3 | 251 Sirathu, 252 Manjhanpur, 253 Chail |
| Prayagraj Gangapar | 5 | 254 Phaphamau, 255 Soraon, 256 Phulpur, 257 Pratappur, 258 Handia |
| Prayagraj Yamunapar | 4 | 259 Meja, 260 Karachhana, 264 Bara (SC), 265 Koraon (SC) |
| Prayagraj Mahanagar | 3 | 261 Allahabad West, 262 Allahabad North, 263 Allahabad South |
| Jaunpur | 5 | 364 Badlapur, 365 Shahganj, 366 Jaunpur, 367 Malhani, 368 Mungra Badshahpur |
| Machhlishahar | 4 | 369 Machhlishahr, 370 Mariyahu, 371 Zafrabad, 372 Kerakat |
| Ghazipur | 7 | 373 Jakhanian, 374 Saidpur, 375 Ghazipur, 376 Jangipur, 377 Zahoorabad, 378 Mohammadabad, 379 Zamania |
| Chandauli | 4 | 380 Mughalsarai, 381 Sakaldiha, 382 Saiyadraja, 383 Chakia |
| Varanasi Jila | 5 | 384 Pindra, 385 Ajagara, 386 Shivpur, 387 Rohaniya, 391 Sevapuri |
| Varanasi Mahanagar | 3 | 388 Varanasi North, 389 Varanasi South, 390 Varanasi Cantt. |
| Bhadohi | 3 | 392 Bhadohi, 393 Gyanpur, 394 Aurai |
| Mirzapur | 5 | 395 Chhanbey, 396 Mirzapur, 397 Majhawan, 398 Chunar, 399 Marihan |
| Sonbhadra | 4 | 400 Ghorawal, 401 Robertsganj, 402 Obra, 403 Duddhi |
