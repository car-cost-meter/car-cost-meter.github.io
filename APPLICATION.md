# Application de calcul des coûts de propriété d'un véhicule

Cette application permet de calculer les coûts de propriété d'un véhicule en tenant compte des différents coûts associés à la propriété d'un véhicule (achat, entretien, assurance, carburant, etc.).

## Fonctionnalités

### Suivi véhicule

L'application permet de suivre les informations d'autant de véhicules que l'utilisateur le souhaite.
Chaque véhicule peut être configuré avec ses propres paramètres (type de carburant, etc.).
On peut considérer que les véhicules sont des "objets" fonctionnels distincts.

Lors de la création d'un véhicule, l'utilisateur doit renseigner le nom du véhicule, le type de véhicule (voiture, utilitaire, moto — pour l'icône de la carte), le type d'énergie utilisé (carburant, électrique, ou hybride rechargeable — la seule distinction utile est le(s) flux d'énergie : litres, kWh, ou les deux), le kilométrage initial, la date d'acquisition, et les paramètres du contrôle technique.

L'onglet "Édition / Acquisition" regroupe tout ce qui concerne le financement du véhicule :
- le **montant initial** versé à la signature (apport ou premier loyer majoré) ;
- la **carte grise** ;
- un sélecteur de **financement** : comptant, crédit, LLD ou LOA. Hors comptant, on déclare un échéancier (périodicité mensuelle par défaut, montant, nombre et date de première échéance — les versements sont déduits automatiquement) ; pour une LOA on précise aussi le montant de levée d'option et si elle est exercée ;
- la **liste des autres coûts d'acquisition**, saisis comme des coûts datés ordinaires.

Deux régimes de calcul en découlent :
- **Possédé** (comptant, crédit, LOA avec option levée) : la dépréciation s'applique — sa courbe est ancrée sur le *total investi* (montant initial + toutes les mensualités + la levée d'option éventuelle, intérêts inclus) à la date d'acquisition. Les mensualités et le versement initial ne sont alors **pas** des coûts : ce sont des dépenses de financement déjà portées par la dépréciation.
- **Loué** (LLD, LOA sans levée) : pas de dépréciation ni de valeur de revente (le sous-onglet Revente est masqué, les données éventuelles sont conservées mais ignorées) ; les loyers sont des coûts, et le versement initial est amorti sur la durée du contrat.

La synthèse présente, année par année : **Dépenses** (sorties de trésorerie réelles : versement initial, mensualités, levée d'option, coûts — fond coloré), **Dépréciation**, **Possession** (dépréciation + contrôles + assurance ; pour les véhicules loués : loyers + amortissement du versement initial + contrôles + assurance), **Usage** (carburant/électricité, entretien, réparations, autres), **Coût total** (possession + usage), la distance parcourue, **Usage/km** et **Coût total/km** (par mile en unités impériales). Le menu **Colonnes** règle les colonnes affichées (réglage mémorisé sur l'appareil, sauf l'année qui reste toujours visible). Une icône graphique dans l'en-tête de chaque colonne affiche un histogramme (années en abscisse, montants en ordonnée, défilement horizontal) ; il est masqué par défaut et un nouveau clic sur l'icône active le ferme. Pour une location, le tableau s'étend jusqu'à la fin du contrat afin de montrer tout l'engagement, levée d'option comprise.

Sous le tableau, la zone repliable **Ventilation des coûts** détaille, pour une période libre, la dépréciation (véhicule possédé) ou les loyers (véhicule loué) — jamais une ligne « acquisition » — puis carburant, entretien, réparation, contrôles, assurance et autres, avec une ligne **Total** égale à la somme des « Coût total » du tableau sur la même période. Elle suit les mêmes filtres de catégories. Un camembert (pourcentages dans les parts d'au moins 6 %, infobulle avec montant et pourcentage au survol) représente cette répartition ; il se place à droite des lignes quand la largeur le permet, dessous sinon.

### Suivi des coûts

L'application permet de suivre les coûts de propriété d'un véhicule en tenant compte des différents coûts associés à la propriété d'un véhicule. Ces coûts sont classés en plusieurs catégories :
- Acquisition (achat, financement, etc. et, **important** estimation de la valeur de revente)
- Entretien (entretien courant : vidange, pneus, révision, etc.)
- Réparation (pannes, casse, carrosserie, etc.)
- Contrôles (essentiellement les contrôles techniques)
- Assurance
- Carburant (y compris l'électricité pour les véhicules électriques)
- Autres

Note de saisie : **tous les champs montants** (coûts, montants de pleins/charges, prix d'achat, estimations de revente, hypothèses du simulateur) acceptent des expressions arithmétiques avec `+ - * /`, les parenthèses, le `%` et la virgule ou le point décimal — ex. `1000*(1+5%)` ou `23,50+4`.

Note sur la valeur de revente :
**Cette valeur peut fluctuer dans le temps. L'utilisateur doit pour lui donner des valeurs datées.**

**Point important :** On doit pouvoir saisir des périodes de prêt (ou location, ou encore vol). Pendant ces périodes, des appoints de carburant peuvent être faits par des tiers sans être saisis dans l'application. Ces périodes doivent être prises en compte dans le calcul de la consommation.
~~Deux possibilités (à trancher) :~~ **Tranché** : on marque ces périodes comme **"consommation inconnue"** (pas d'extrapolation à partir des périodes encadrantes).

On a exactement le même problème pour des appoints de carburant sans volume (on peut imaginer une déclaration d'un appoint de 50€ sans savoir le volume, ça peut typiquement être le cas pour un historique).

### Calcul de la consommation

L'application calcule la consommation de carburant ou d'électricité en fonction des données saisies par l'utilisateur.

La prise en compte des véhicules électriques et hybrides rechargeables impose de faire un calcul plus complexe qu'un simple "Entre deux pleins" car il est rare de faire le plein sur un véhicule électrique.

**Obsolète :** Les calculs ne peuvent se faire qu'entre des **pleins** de carburant (les apports ponctuels sont pris en compte dans le volume total entre deux pleins, mais, sans plein, on ne peut pas calculer la consommation au kilomètre fiable).
En effet, on peut parfaitement avoir un véhicule, dont on n'a pas noté les appoints de carburant, depuis son achat. Certaines applications ignorent ce cas de figure ce qui leur fait donner des consommations fantaisistes. Dans cette application, on fera attention à bien faire des calculs "entre pleins".

Il y a plusieurs cas de figure suivant le type d'appoint de carburant :
- Le plus simple : L'utilisateur a fait le plein et a noté la quantité consommée.
- //TODO

**Implémenté (liste de l'onglet Édition)** : chaque plein ou charge affiche le **prix unitaire** (€/L ou €/gal, €/kWh) dès que la quantité et le montant sont connus, et la **consommation de la fenêtre** quand l'entrée est marquée « complet » : elle est calculée entre le kilométrage du précédent plein complet et celui du plein courant, en sommant tous les appoints postérieurs au plein précédent (le volume du plein précédent, brûlé avant son relevé kilométrique, est exclu). La fenêtre est « inconnue » — rien n'est affiché — si un appoint sans volume, un coût de catégorie Carburant ou une période de prêt s'y trouve.

### Calcul des coûts

L'application calcule les coûts de propriété d'un véhicule en fonction des données saisies par l'utilisateur.

En particulier, elle calcule :
- Les coûts kilométriques (coût par kilomètre) en fonction des coûts et des kilomètres parcourus.
- Le coût total de possession (achat, entretien, assurance, etc.) annuel.

La valeur de revente vient en déduction du coût total de possession.

Ces calculs sont réalisés pour chaque véhicule individuellement, pour chaque année.
On peut exclure certains coûts de ces calculs via un filtrage par catégorie (Acquisition, Entretien, Réparation, Contrôles, Assurance, Carburant, Autres).

On peut afficher des graphiques d'évolution par an pour visualiser les coûts et la consommation.
On peut détailler les coûts par catégorie, pour une période librement définie.

Dans les calculs de coûts, la part « acquisition » d'un véhicule possédé est la dépréciation : total investi à l'acquisition (versement initial + mensualités + levée d'option, intérêts inclus) moins la valeur de revente. Pour un véhicule loué, ce sont les loyers versés plus le versement initial amorti sur la durée du contrat. Quand une date ne tombe pas exactement sur une date pour laquelle on a une valeur de revente, on interpole linéairement la valeur de revente entre points connus (c'est une approximation, on marquera ça en TODO).

### Rappel des contrôles techniques

L'application permet de suivre les contrôles techniques des véhicules et d'afficher la date du prochain contrôle technique, en fonction de la date du dernier contrôle technique et de la fréquence de contrôle technique (par défaut tous les 2 ans - modifiable dans les paramètres du véhicule).

### Correction des données

L'application permet de corriger toutes les données saisies par l'utilisateur, y compris les effacer (après confirmation).

### Simulateur de coûts avant achat

Le simulateur compare des **scénarios d'acquisition** : différents véhicules, différents modes de financement. Il vit sous `/app/calc` ; l'écran est accessible sans compte (l'éditeur travaille alors sur un brouillon non enregistré, avec un rappel pour se connecter).

**Simulations enregistrées.** Une simulation a un **nom** (obligatoire, saisi dans le formulaire, modifiable ensuite) et est conservée avec les véhicules dans `car-cost-meter.json` (clé `simulations`, format 1.2, absente tant qu'il n'y en a pas). Pour la synchronisation c'est un **grain à part entière** (id de grain `sim:<id>`, à côté des grains véhicules) : une modification simultanée de deux simulations, ou d'une simulation et d'un véhicule, se résout automatiquement ; seule la même simulation modifiée des deux côtés est un conflit, résolu dans la même boîte de dialogue que les véhicules. Chaque simulation s'affiche comme une **carte** (mêmes cartes que les véhicules : icône du type, énergie, financement, durée, coût par mois, coût total et par unité de distance) ; la carte en pointillés ouvre le formulaire d'une nouvelle simulation (`/app/calc/new`) : il démarre **vierge** (aucun montant n'est supposé ; seuls les menus ont leur première valeur) et la simulation n'existe, et n'est enregistrée, qu'au clic sur « Créer la simulation » (qui ramène aux cartes) (« ← Simulations » abandonne sans rien laisser). Deux icônes sur la carte permettent de la **dupliquer** (variante : autre financement, autre durée… ; le nom de la copie est demandé et l'éditeur s'ouvre dessus) et de la supprimer (après confirmation). Dans l'éditeur, les chapitres du formulaire (Véhicule, Acquisition et financement, Fin de période, Usage) se replient ; l'état est mémorisé sur l'appareil et un chapitre replié contenant une saisie invalide est signalé en rouge.

**Contenu d'une simulation.** Véhicule (type, énergie carburant ou électrique) ; acquisition et financement (comptant, crédit, LLD ou LOA — mêmes règles que pour un véhicule suivi : montant initial, mensualité et nombre de mensualités, levée d'option et option levée ou non, carte grise) ; durée de détention ; fin de période (valeur de revente, **frais de remise en état**) ; usage (distance annuelle, assurance, entretien, autres coûts, consommation et prix de l'énergie, dans les unités de l'utilisateur). Tous les montants acceptent les formules. Les résultats suivent le formulaire en direct ; l'enregistrement est explicite (le bouton apparaît quand le formulaire diffère de la version enregistrée) et ramène à l'écran des cartes, comme « Créer la simulation ». Le nom, obligatoire, est entouré de rouge tant qu'il est vide.

**Calcul.** Il reprend les deux régimes des véhicules :
- *Acheté* (comptant, crédit, LOA avec option levée) : le coût d'acquisition est la dépréciation — tout ce qui est investi (apport, mensualités intérêts compris, levée d'option) moins la valeur de revente, étalée mensuellement ; les mensualités ne sont pas un coût.
- *Loué* (LLD, LOA rendue) : les loyers sont des coûts, le versement initial est amorti sur les loyers, ni dépréciation ni revente ; la durée simulée est celle du contrat. Pour un crédit dont l'échéancier dépasse la durée de détention, la simulation couvre tout l'échéancier.
- La carte grise est un coût dans les deux cas (jamais récupérée) ; assurance, entretien, autres coûts et énergie sont répartis sur les mois ; les **frais de remise en état** tombent le dernier mois — facturés par le loueur à la restitution d'un véhicule loué, ou payés avant la revente d'un véhicule acheté.
Les résultats : coût par mois, coût total, coût par unité de distance, dépenses (sorties de trésorerie réelles, revente non déduite), revente, ventilation par poste (barre empilée) et tableau année par année (dépenses, possession, usage, total).

**Euros constants.** Même principe que pour les véhicules : les montants sont ceux de leur date de paiement, chaque flux est multiplié par un facteur de niveau de prix à sa date (`PriceFactor` côté véhicules, `SimFactor` ici). Le futur n'a pas d'indice INSEE : le facteur vient d'une **inflation annuelle supposée** (2 % par défaut, réglable ; case et taux mémorisés sur l'appareil, dans un bandeau en tête de la section Simulations qui vaut pour tous ses écrans : cartes, éditeur, comparaison) et la base est la date de signature. Chaque borne de la dépréciation est convertie au facteur de sa propre date — le total investi est la somme des flux d'investissement (apport, mensualités, levée d'option) à leur facteur, la revente est prise au facteur de la fin : en euros constants un crédit remboursé plus tard coûte moins cher que le même montant payé comptant.

**Comparaison.** Deux simulations se comparent depuis la liste (cocher deux cartes puis « Comparer »), les deux scénarios pouvant ensuite être changés dans l'écran de comparaison. L'écran affiche une phrase de synthèse (quel scénario revient moins cher par mois, de combien), les barres de coût mensuel sur une échelle commune, puis un tableau poste par poste avec l'écart B − A (vert = B meilleur) lu **par mois** (la base juste quand les durées diffèrent), **sur la durée** ou **par unité de distance**, avec la trésorerie dépensée et la revente. Les euros constants s'appliquent aussi à la comparaison.

### Stations service à proximité

Un écran dédié (accessible sans compte) liste les stations service à proximité de la position de l'utilisateur (géolocalisation navigateur). Un panneau de filtres repliable permet de régler : le rayon de recherche, le carburant (persistés d'une session à l'autre, comme tous les réglages du panneau), la ou les marques (menu à cocher incluant « Sans marque »), le type d'implantation (autoroute / hors autoroute / tous) et « Ouvert uniquement » (fermées au moment de la consultation exclues). Seules les stations vendant le carburant choisi apparaissent ; elles sont triées par prix croissant et les 30 meilleures sont affichées avec le compte total des correspondances.

Chaque carte indique la marque (quand elle est connue), l'adresse, les horaires du jour, les ruptures de stock, les badges 24/7 et autoroute, la distance avec une flèche de direction (repère nord), et un lien `geo:` qui ouvre l'application de navigation — le lien prend la forme d'une épingle à point d'interrogation quand les coordonnées proviennent du géocodage gouvernemental non vérifié (pas de correspondance OSM). Les stations fermées à l'instant de la consultation, ou en rupture du carburant choisi, sont affichées estompées.

Les stations de la recherche (toutes, et non les seules 30 de la liste) sont placées sur une carte [MapLibre GL JS](https://maplibre.org/) (fond vectoriel [OpenFreeMap](https://openfreemap.org/), données OpenStreetMap), chacune par une pastille portant son prix. Le contour de la pastille (vert / orange / rouge) la situe par terciles parmi les prix affichés à l'écran (le moins cher de chaque groupe ou pastille seule ; recalculé à chaque déplacement), un contour en pointillés signale une position incertaine, et l'estompage suit celui des cartes. Les pastilles qui se chevaucheraient sont regroupées (`domain/clustering.ts`, en pixels écran) : le groupe est posé sur sa station la moins chère, affiche la fourchette de prix et le nombre de stations, et un clic zoome dessus. La position de l'utilisateur est marquée avec son cercle de précision. Quand l'utilisateur déplace ou zoome la carte, la liste se met à jour automatiquement (après une courte pause) avec la zone visible, hors partie couverte par le tiroir : mêmes filtres, 30 stations les moins chères, distances toujours mesurées depuis la position de l'utilisateur, carburant conservé, sans recadrage de la carte. Les mouvements faits par l'application (recentrage sur une station) ne changent pas la liste ; le bouton de recentrage ou un changement de rayon revient à la recherche autour de l'utilisateur. Sélectionner une station (pastille ou carte) la met en évidence des deux côtés ; la sélectionner à nouveau, ou toucher le fond de carte, la désélectionne. Un bouton affiche la carte en plein écran (superposition couvrant toute la fenêtre) ; choisir une station, le même bouton ou Échap en sort. Si la station sélectionnée n'est pas parmi les 30, sa carte est ajoutée en tête de liste. Sur écran large (≥ 900 px) ou en paysage (≥ 600 px) la liste occupe une colonne à gauche de la carte ; sinon la carte occupe tout l'écran et la liste est un tiroir à trois états (replié / mi-hauteur / plein) manipulable par tap ou glissement de la poignée. MapLibre est vendorisé (`web/vendor/maplibre-gl`) et chargé à la demande à l'ouverture de l'écran ; si la carte ne peut pas démarrer (hors-ligne au premier chargement, pas de WebGL), la liste occupe tout l'écran. Les tuiles ne sont pas mises en cache : hors-ligne le fond de carte est vide mais les pastilles restent affichées.

Quand la précision de la géolocalisation atteint 500 m ou plus (typiquement un fallback IP sans données WiFi), l'écran l'affiche explicitement (« Position estimée à ±X km ») — en couleur d'avertissement quand l'imprécision dépasse le rayon de recherche, les résultats étant alors peu fiables.

Les données proviennent d'un fichier `stations.json` condensé (~1 Mo) généré toutes les heures par le pipeline [fuel2gist](https://github.com/fathzer/fuel2gist) à partir du flux instantané de [data.economie.gouv.fr](https://data.economie.gouv.fr/explore/dataset/prix-des-carburants-en-france-flux-instantane-v2/), enrichi avec les données OpenStreetMap, et publié sur un Gist. Le fichier est conservé dans le cache navigateur (Cache Storage) : **une version générée le jour même n'est jamais retéléchargée sans action explicite** (bouton « Actualiser » de l'écran), en revanche **une version plus ancienne est re-téléchargée en arrière-plan au démarrage de l'application**, même si l'écran n'est pas ouvert — les prix restent ainsi disponibles hors-ligne.

### Prise en compte de l'inflation

L'application permet de prendre en compte l'inflation dans tous les calculs de coûts. en utilisant les barêmes publiés par l'INSEE disponible dans le gist https://gist.github.com/fathzer/5646b5558f759655717914400cc50a03.

Pour la dépréciation en euros constants, chaque borne de la période (le total investi à l'acquisition, puis la valeur de revente en fin de chaque période) est convertie au facteur de sa propre date ; la dépréciation affichée est la différence entre la valeur constante précédente et la valeur constante courante.

## Sauvegarde des données

Les données seront sauvegardées grâce à l'API de https://github.com/fathzer/ts-cloud-storage-manager.
Un fichier unique "car-cost-meter.json" sera créé dans le dossier de l'utilisateur.
La réconciliation des données se fera au niveau de chaque véhicule et de chaque simulation (des conflits sur des modifications simultanées de deux éléments différents seront résolus automatiquement).
Les providers proposés sont **Dropbox** et **Microsoft OneDrive**, plus un mode **démo en lecture seule** alimenté par un fichier d'exemple publié sur un Gist.

Les settings, eux, seront sauvegardés dans le localStorage. Ils incluent la langue, le thème, les unités (localisées par défaut : km + L/100km en français, mi + mpg en anglais — modifiables manuellement) et le symbole de devise (pas de conversion de change). La prise en compte de l'inflation s'appuie sur les indices INSEE : c'est une fonctionnalité **spécifique à la France**, affichée comme telle.

### Import/export
Données au format JSON tel que celui sauvegardé dans le cloud.
- Import : chargement d'un fichier JSON dans l'application.
- Export : sauvegarde d'un fichier JSON depuis l'application.

## UI

L'application sera développée en pur TypeScript. Si possible sans framework externe, à l'exception de la librairie de gestion des stockages cloud.

Ce sera une application web responsive (mobile-first) installable comme une application progressive web app (PWA).

Elle aura deux thèmes : clair et sombre (sélectionnés par défaut par le système de l'utilisateur et modifiables manuellement dans les settings).

**TOUS** les textes et libellés seront traduits en français et en anglais dans une structure apte à l'extension future à d'autres langues (permettant, par exemple, l'import export dans Crowdin).

Le design devra être modulaire et éviter au maximum les redondances de code. Il devra maximiser le découpage en composants réutilisables.

## L'hébergement sera effectué sur GitHub Pages
