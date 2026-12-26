# Deceit 1 · Cosmétiques

Ouvre `index.html`. La page lit le fichier [unlocks.csv de DeceitAPI](https://github.com/BaselineGG/DeceitAPI/blob/master/resources/unlocks.csv) sans envoyer de cookie. Si GitHub est indisponible, choisis **Données et import** puis **Ouvrir un CSV**. Les données importées restent dans cet onglet.

- Appuie sur **/** pour chercher. Entre plusieurs mots dans l’ordre que tu veux, par exemple `Noël légendaire`. Le moteur reconnaît les accents, les espaces et les tirets bas. `#5` vise un identifiant exact.
- **Entrée** ouvre le premier résultat. Clique sur un nom pour consulter ses indicateurs et les autres entrées du même nom. **Échap** revient à la liste ou efface la recherche.
- Une étoile marque un identifiant précis. Seuls ces numéros sont conservés dans le navigateur. Les règles de stockage des fichiers locaux varient selon le navigateur. En cas de refus, garde l’onglet ouvert et exporte les favoris avant de le fermer.
- **Exporter en CSV** prend tous les résultats du filtre, sur toutes les pages. Le fichier contient les dix colonnes de la source en UTF-8. Les valeurs sont nettoyées des espaces de bord. Une apostrophe protège les champs qui commencent comme une formule de tableur.

## Lire les données

`Vault`, `Base Reward`, `Default Unlock` et `Exclusive` sont quatre colonnes distinctes. La valeur de Vault décrit le fichier historique et ne garantit aucune disponibilité actuelle. Une valeur vide reste inconnue. L’année se rapporte à l’événement.

Pour distinguer les homonymes, ajoute un index JSON `deceit-skins-index-v1` produit avec Deceit Skins. La liaison exige le même identifiant et la concordance du nom, de la rareté, de l’événement et de l’année. Les désaccords sont comptés et restent sans attribution. Le filtre **Sans correspondance** les inclut. Coche **Inclure personnage et équipement** pour ajouter ces deux colonnes à l’export. Un nouveau CSV détache l’index précédent.

Chaque fichier peut peser jusqu’à 3 Mio. Le catalogue accepte 20 000 entrées UTF-8 avec des identifiants uniques. Un échec de lecture conserve le dernier tableau chargé.

## Construire une édition hors ligne

Node.js 22 ou plus récent suffit. Le dossier de sortie doit déjà exister. Garde le fichier autonome hors des dossiers publiés. Il contient les données que tu lui fournis.

```sh
node build.mjs --csv /chemin/unlocks.csv --output /chemin/Deceit-1.html
node build.mjs --csv /chemin/unlocks.csv --index /chemin/index.json --output /chemin/Deceit-1-avec-index.html
```

La commande refuse d’écraser un fichier existant. Cette édition interdit les requêtes de données dans sa politique de sécurité. **Recharger la source** restaure le contenu intégré.

## Modifier le site

Les sources sont dans `src/`. Garde `index.html` synchronisé avec elles. La version publique ne contient aucun catalogue ni index intégré.

```sh
node build.mjs
node build.mjs --check
node --test tests/*.test.mjs
```

Pour les parcours simulés, fournis Playwright Core et les navigateurs correspondants. Les tests interceptent les requêtes et travaillent sur des données fictives. Ils sont indépendants du service distant.

```sh
PLAYWRIGHT_CORE=/chemin/node_modules/playwright-core node tests/browser.cjs chromium
PLAYWRIGHT_CORE=/chemin/node_modules/playwright-core node tests/browser.cjs firefox
PLAYWRIGHT_CORE=/chemin/node_modules/playwright-core node tests/browser.cjs webkit
```
