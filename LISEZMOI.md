# Exhortation Biblique en 1 clic — mise en ligne sur GitHub Pages

Contenu du dossier : index.html (l'application), manifest.json et sw.js (installation sur le téléphone), icon-192.png et icon-512.png (icône).

## 1. Mettre les fichiers sur GitHub
1. Sur github.com (compte Arnores), bouton « New repository ».
2. Nom : exhortation-biblique. Visibilité : Public (obligatoire pour GitHub Pages gratuit). Créer.
3. « uploading an existing file » : glisser les 5 fichiers, puis « Commit changes ».

## 2. Activer GitHub Pages
Settings > Pages > Source : « Deploy from a branch », Branch : main, dossier / (root) > Save.
Après 1 à 2 minutes, l'app est en ligne : https://arnores.github.io/exhortation-biblique/

## 3. Générer les messages

**Sans clé (gratuit)** : remplissez les réglages et l'inspiration, appuyez sur « Générer le message », puis sur « Envoyer à mon app d'IA » : le téléphone affiche les apps d'IA installées (Claude, ChatGPT, Gemini…), la demande y arrive déjà écrite. Des boutons ouvrent aussi les sites de Claude, ChatGPT, Gemini et DeepSeek (demande copiée). Dans l'IA, appuyez sur « Copier » sous la réponse et revenez : l'app propose « Coller la réponse » en un geste (ou colle toute seule si le téléphone l'a autorisé), puis met en page pour Word ou PDF. On peut aussi « Partager » la réponse vers « Exhortation Biblique ». Si Android ferme l'app pendant qu'on est dans l'IA, elle reprend au même endroit.

**Avec une clé API (facultatif, payant)** : la génération se fait directement dans l'app.
1. Créer un compte sur https://platform.claude.com/ et ajouter du crédit (Billing).
2. API Keys > Create Key, copier la clé (sk-ant-...).
3. Dans l'app, ouvrir « Clé API Claude », coller la clé, « Enregistrer la clé ».
La clé reste sur le téléphone ; elle n'est jamais dans les fichiers GitHub. Coût indicatif : 0,10 à 0,40 $ par message.

## 4. Installer sur le téléphone
Ouvrir le lien dans Chrome > menu ⋮ > « Ajouter à l'écran d'accueil ».

## 5. Application Android (APK)
Le dossier `android/` contient l'application Android : elle ouvre le site en plein écran (Trusted Web Activity), avec la même icône. Toute modification du site apparaît donc aussi dans l'application, sans la réinstaller.

À chaque modification du dossier `android/`, GitHub la compile tout seul (onglet Actions > « Application Android »). Sur la branche main, le fichier est publié ici :
https://github.com/Arnores/exhortation-biblique/releases/latest/download/exhortation-biblique.apk
Le lien « Télécharger l'application Android » en bas de l'app pointe vers ce fichier.

**Clé de signature (à faire une fois)** : Settings > Secrets and variables > Actions > New repository secret
- `ANDROID_KEYSTORE_B64` : contenu du fichier ANDROID_KEYSTORE_B64.txt
- `ANDROID_KEYSTORE_PASSWORD` : le mot de passe de MOT-DE-PASSE.txt
Gardez une copie de la clé (exhortation-release.keystore) en lieu sûr : sans elle, plus aucune mise à jour possible sur le Play Store.

**Enlever la barre d'adresse (facultatif)** : créer un dépôt public nommé `arnores.github.io`, y ajouter le fichier `.well-known/assetlinks.json` (copie de `android/assetlinks.json`), activer GitHub Pages sur ce dépôt.

## 6. Essai gratuit et abonnement (codes Chariow)
L'app est gratuite 30 jours, puis payante : 1 500 FCFA par mois ou 15 000 FCFA par an.

- Chaque utilisateur s'inscrit avec son numéro WhatsApp ou son e-mail. Le décompte des 30 jours se fait sur un petit serveur (dossier `serveur/`, Cloudflare Workers, gratuit) : effacer l'app ne relance pas l'essai.
- Après l'essai, l'utilisateur achète un code sur Chariow (produits « Licences ») et le colle dans l'app. Le serveur vérifie le code auprès de Chariow ; un code ne sert qu'à un seul compte.
- La demande envoyée à l'IA (modèles de prédication, consignes) est construite par le serveur : sans accès valide, l'app ne la produit plus.

Le serveur est déployé tout seul par GitHub (onglet Actions > « Serveur d'accès ») dès que ces 4 secrets existent (Settings > Secrets and variables > Actions) :
- `CLOUDFLARE_API_TOKEN` et `CLOUDFLARE_ACCOUNT_ID` : compte Cloudflare (jeton modèle « Edit Cloudflare Workers »)
- `CHARIOW_API_KEY` : clé API Chariow avec les droits `licenses.read` et `licenses.write`
- `TOKEN_SECRET` : longue phrase aléatoire (fournie dans les fichiers du projet)

Dans `index.html`, `SERVEUR` donne l'adresse du serveur et `ACHAT` les liens Chariow des produits « 1 mois » et « 1 an ».

## 7. Tableau de bord des utilisateurs (privé)
Adresse : https://exhortation-biblique.arnores.workers.dev/tableau-de-bord

La page demande une clé (fournie dans les fichiers du projet, `CLE-TABLEAU-DE-BORD.txt`). Elle affiche, mis à jour toutes les 2 minutes :
- inscrits au total, essais gratuits en cours, abonnés payants, essais terminés sans abonnement ;
- aujourd'hui : actifs dans la dernière heure, actifs du jour, messages préparés, nouvelles inscriptions, illustrations ;
- les 14 derniers jours, et les 10 dernières inscriptions (numéros masqués).

Les comptes d'activité commencent le jour de la mise en ligne du tableau de bord ; les inscriptions comptent depuis le début. Le code ne contient que l'empreinte de la clé (`ADMIN_KEY_HASH` dans `serveur/wrangler.toml`) : pour changer de clé, remplacer cette empreinte.
