# Australian traffic reference fleet

Researched 2026-09-05. The selection uses the complete **2025 calendar year**, not a single month or incomplete 2026 year. Scope is **utes and off-road 4WD wagon model families**. It excludes road-focused crossover SUVs, such as RAV4, CX-5 and Outlander. These are model-family totals: where a family has both 4x2 and 4x4 variants, both are counted. It is therefore not a ranking of exclusively four-wheel-drive registrations.

The following filtered ranking was compiled from the [Chasing Cars 2025 model table](https://www.chasingcars.com.au/news/car-industry/top-100-most-popular-cars-in-australia-in-2025-best-selling-vehicles/), with leading ute and wagon totals cross-checked against [RACV's annual results](https://www.racv.com.au/royalauto/transport/cars/australian-new-car-sales-2025.html).

| Fleet rank | Model inspiration | 2025 Australian sales |
| --- | --- | ---: |
| 1 | Ford Ranger | 56,555 |
| 2 | Toyota HiLux | 51,297 |
| 3 | Isuzu D-Max | 26,839 |
| 4 | Ford Everest | 26,161 |
| 5 | Toyota LandCruiser Prado | 26,106 |
| 6 | Mitsubishi Triton | 18,900 |
| 7 | BYD Shark 6 | 18,073 |
| 8 | Isuzu MU-X | 15,458 |
| 9 | Mazda BT-50 | 14,797 |
| 10 | Toyota LandCruiser wagon / 300 inspiration | 12,290 |
| 11 | Toyota LandCruiser pickup/cab-chassis / 79 inspiration | 10,301 |
| 12 | GWM Cannon, excluding Alpha | 9,888 |
| 13 | Nissan Navara | 7,249 |
| 14 | Suzuki Jimny | 7,027 |
| 15 | Nissan Patrol | 6,263 |
| 16 | Mitsubishi Pajero Sport | 6,052 |
| 17 | Volkswagen Amarok | 5,392 |
| 18 | GWM Tank 300 | 5,035 |
| 19 | LDV T60 / T60 Max | 4,301 |
| 20 | Kia Tasman | 4,196 |

GWM figures vary with grouping. [GWM's own annual release](https://www.gwmanz.com/au/news/gwm-maintains-28-year-reign-as-china-s-no-1-pickup-brand/) reports 12,412 for the Cannon lineup. The [Cannon/Alpha breakdown](https://www.cars24.com.au/car-news/gwm-tops-chinese-brands-australia-2025/) identifies 9,888 Cannon plus 2,524 Alpha. This fleet uses Cannon alone. LandCruiser counts remain their published wagon and pickup/cab-chassis groups; a 300-style wagon and 79-style tray ute represent them artistically.

## Visual references and interpretation

These are original procedural game models inspired by the real vehicles, not licensed manufacturer assets or exact CAD replicas. Game dimensions are fitted to the crossing and are not real vehicle measurements. Sales rank chooses the fleet; visual styling selects a recognisable recent generation and can combine trim/accessory cues.

- Ford family: broad bonnet, horizontal grille and C-shaped lights. [Ford design reference](https://media.ford.com/content/fordmedia/img/au/en/media-kits/2022/everest.html).
- Toyota: upright heritage wagon and flat tray workhorse silhouettes. [Prado](https://www.toyota.com.au/prado), [70 Series](https://www.toyota.com.au/landcruiser-70).
- Isuzu: angular front treatment and differing ute/wagon rooflines. [D-Max design](https://www.isuzuute.com.au/d-max/design), [2025 MU-X](https://www.isuzuute.com.au/discover/news/2025-isuzu-mu-x).
- Mitsubishi: split-light/shield-inspired fascia. [Pajero Sport](https://www.mitsubishi-motors.com.au/vehicles/pajero-sport), [Triton brochure](https://www.mitsubishi-motors.com.au/content/dam/mmal/pdfs/vehicle-brochures/26MY%20Triton%20Brochure.pdf).
- Distinctive contemporary utes: [BYD Shark 6](https://bydautomotive.com.au/brochures/BYD-SHARK-6-2025.pdf), [Mazda BT-50](https://www.mazda.com.au/mazda-news/bold-new-mazda-bt-50/), [Amarok](https://www.volkswagen.com.au/en/models/amarok.html), [LDV T60 Max](https://www.ldvautomotive.com.au/vehicles/ldv-t60-max-ute/), [Tasman brochure](https://www.kia.com/content/dam/kwcms/au/en/images/pdf/tasman/kia-tasman-brochure.pdf).
- Nissan: the 2021–25 Navara generation and rounded Patrol wagon. [Navara accessory reference](https://www.nissan.com.au/content/dam/Nissan/AU/Files/Brochures/Models/Navara/NISAS23264_Navara_MY21_Accessories_Launch_Brocure_v07_WEB.pdf), [Patrol](https://www.nissan.com.au/vehicles/browse-range/patrol.html).
- Compact/upright wagons: [Jimny](https://www.suzuki.com.au/vehicles/4x4/jimny/), [Tank 300](https://www.gwmanz.com/au/models/suv/tank-300/).

The bonus tourist bus is inspired by the [Toyota Coaster](https://www.toyota.com.au/coaster): a high roof, long side-window band, side entry and visible passengers. It is additional to the ranked twenty. Its fictional operator, luggage and tourist antics belong to the game.

Inspect the rendered fleet locally at `/fleet.html`. Traffic cycles through the catalog rather than loading twenty large vehicles onto the crossing at once. Every model retains rolling wheel pivots and a shared server/render identity.

## Crossing photograph

The user-supplied photograph shows an irregular rock line along the left side of the wet road, with broken whitewater and larger near-bank rocks. The game translates that into one rough barrier outside the drivable road and a few bank boulders. The screenshot is visual reference only; no exact scale, compass direction or surveyed geometry is inferred. Shared convex hull vertices drive both rendering and solid physics; player movement uses conservative hull bounds.
