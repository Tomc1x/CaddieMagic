/** Dictionnaire français. Clé = texte anglais (langue par défaut). */
export const fr: Record<string, string> = {
  // Navigation & général
  "Home": "Accueil", "Lists": "Listes", "Scan": "Scanner", "Stock": "Stock", "More": "Plus", "Stores": "Magasins", "Store": "Magasin",
  "Recipes": "Recettes", "Meal planner": "Planning repas", "Receipts": "Tickets", "Spending": "Dépenses", "Next trip": "Prochaines courses",
  "Alerts": "Alertes", "Settings": "Réglages", "Planner": "Planning", "Search": "Rechercher", "Search products": "Rechercher un produit",
  "Skip to content": "Aller au contenu", "Main navigation": "Navigation principale", "Scan a product": "Scanner un produit",
  "You're offline — changes will sync when you're back.": "Vous êtes hors ligne — vos modifications seront synchronisées au retour du réseau.",
  "Back": "Retour", "Close": "Fermer", "Cancel": "Annuler", "Save": "Enregistrer", "Add": "Ajouter", "Edit": "Modifier", "Delete": "Supprimer",
  "Remove": "Retirer", "Continue": "Continuer", "Finish": "Terminer", "Create": "Créer", "All": "Tout", "Show": "Afficher", "Filter": "Filtrer",
  "Name": "Nom", "Date": "Date", "Price": "Prix", "Total": "Total", "Saved": "Enregistré", "Today": "Aujourd'hui", "Yesterday": "Hier", "Open": "Ouvert",
  "Free": "Gratuit", "Role": "Rôle", "Progress": "Progression", "Map": "Carte", "Map preview": "Aperçu de la carte", "Group by": "Regrouper par",
  "Category": "Catégorie", "Quantity": "Quantité", "Unit": "Unité", "Units": "Unités", "Product": "Produit", "Brand": "Marque", "Address": "Adresse",
  "Email": "E-mail", "Password": "Mot de passe", "Language": "Langue", "Theme": "Thème", "System": "Système", "Light": "Clair", "Dark": "Sombre",
  "Currency": "Devise", "Metric": "Métrique", "Imperial": "Impérial", "Fewer": "Moins", "Method": "Préparation", "Ingredients": "Ingrédients",
  "Ingredient": "Ingrédient", "Servings": "Portions", "People": "Personnes", "Dish": "Plat", "Recipe": "Recette", "Matched product": "Produit associé",
  "Location": "Emplacement", "Webhook": "Webhook", "Member": "Membre", "Admin": "Admin", "You": "Vous", "Invite": "Inviter", "Used": "Utilisé", "Added": "Ajouté",
  "Weekly meal plan": "Planning hebdomadaire des repas", "Leftovers": "Restes", "Sign in": "Se connecter", "Sign out": "Se déconnecter",

  // Auth & onboarding
  "Welcome back": "Bon retour", "Your household's shopping, all in one place.": "Les courses de votre foyer, au même endroit.",
  "New here?": "Nouveau ici ?", "Create an account": "Créer un compte", "Enter a valid email address": "Saisissez une adresse e-mail valide",
  "Forgot your password?": "Mot de passe oublié ?", "Create your account": "Créez votre compte", "Set up your household in a couple of minutes.": "Configurez votre foyer en quelques minutes.",
  "Already have an account?": "Vous avez déjà un compte ?", "Your name": "Votre nom", "At least 8 characters": "8 caractères minimum",
  "Household": "Foyer", "Utensils": "Ustensiles", "First store": "Premier magasin", "Step {{n}} of {{total}}": "Étape {{n}} sur {{total}}",
  "Tell us about your household": "Parlez-nous de votre foyer", "Household name": "Nom du foyer", "How many people?": "Combien de personnes ?",
  "What's in your kitchen?": "Qu'y a-t-il dans votre cuisine ?", "We'll only suggest recipes you can actually cook.": "Nous ne proposerons que des recettes réalisables.",
  "Where do you shop?": "Où faites-vous vos courses ?", "Add your usual store to sort lists by aisle and compare prices.": "Ajoutez votre magasin habituel pour trier les listes par rayon et comparer les prix.",
  "Use my location": "Utiliser ma position", "or enter it manually": "ou saisissez-le à la main", "Store name": "Nom du magasin",
  "Invite your household": "Invitez votre foyer", "They'll share lists, stock and planning with you.": "Ils partageront listes, stock et planning avec vous.",

  // Accueil
  "Hello, {{name}}": "Bonjour, {{name}}", "Loading": "Chargement", "Can't reach the server": "Serveur injoignable", "Check your connection and try again.": "Vérifiez votre connexion et réessayez.", "{{done}} of {{total}} items in the basket": "{{done}} article(s) sur {{total}} dans le panier", "Shared": "Partagée",
  "Suggested next trip": "Prochaines courses suggérées", "Save about {{amount}} at {{store}}": "Économisez environ {{amount}} chez {{store}}", "See why": "Voir pourquoi",
  "Needs your attention": "À surveiller", "Expires {{date}}": "Expire {{date}}", "Low stock": "Stock bas", "Low": "Bas", "Price drops": "Baisses de prix",
  "All prices": "Tous les prix", "Tonight": "Ce soir", "{{n}} people · {{min}} min": "{{n}} pers. · {{min}} min",

  // États
  "We couldn't find that page": "Page introuvable", "It may have been moved, or the link is wrong.": "Elle a peut-être été déplacée, ou le lien est incorrect.",
  "Back home": "Retour à l'accueil", "Something spilled": "Oups, ça a débordé", "An unexpected error occurred. Your data is safe.": "Une erreur inattendue s'est produite. Vos données sont en sécurité.",
  "Try again": "Réessayer", "Admins only": "Réservé aux admins", "Ask your household admin for access.": "Demandez l'accès à l'admin du foyer.",
  "You're offline": "Vous êtes hors ligne", "Your shopping list is still available. New products need a connection.": "Votre liste reste disponible. Les nouveaux produits nécessitent une connexion.",
  "Open my lists": "Ouvrir mes listes", "Back in a few minutes": "De retour dans quelques minutes", "We're updating CaddieMagic.": "Nous mettons CaddieMagic à jour.",

  // Scan & produits
  "Torch": "Lampe torche", "Camera viewfinder": "Viseur de la caméra", "Point the camera at a barcode": "Pointez la caméra vers un code-barres",
  "Preview: tap a product to simulate a scan": "Aperçu : touchez un produit pour simuler un scan", "Unknown code": "Code inconnu",
  "Enter the code manually": "Saisir le code à la main", "Enter a barcode": "Saisir un code-barres", "Barcode": "Code-barres", "8 to 13 digits": "8 à 13 chiffres",
  "Look up": "Rechercher", "Product found": "Produit trouvé", "Add to list": "Ajouter à la liste", "Add to stock": "Ajouter au stock", "View details": "Voir la fiche",
  "Added to Saturday shop": "Ajouté à « Courses du samedi »", "Added to stock": "Ajouté au stock", "We couldn't find it": "Introuvable",
  "We checked every source. Add it once and CaddieMagic will remember it for next time.": "Nous avons interrogé toutes les sources. Ajoutez-le une fois, CaddieMagic s'en souviendra.",
  "Create this product": "Créer ce produit", "Product not found": "Produit introuvable", "Try searching again.": "Essayez une nouvelle recherche.",
  "Nutri-Score {{grade}}": "Nutri-Score {{grade}}", "Source: {{source}} · {{pct}}% confidence": "Source : {{source}} · confiance {{pct}} %",
  "Prices by store": "Prix par magasin", "Price history": "Historique des prix", "Cheapest": "Le moins cher", "Nutrition per 100 g / 100 ml": "Valeurs nutritionnelles pour 100 g / 100 ml",
  "Energy": "Énergie", "Fat": "Matières grasses", "Sugars": "Sucres", "Protein": "Protéines", "Salt": "Sel", "Energy (kcal)": "Énergie (kcal)", "Fat (g)": "Matières grasses (g)",
  "Sugars (g)": "Sucres (g)", "Protein (g)": "Protéines (g)", "Salt (g)": "Sel (g)", "Price up": "Prix en hausse", "Price down": "Prix en baisse", "Price stable": "Prix stable",
  "Correct product": "Corriger le produit", "New product": "Nouveau produit", "Saved for your household and reused on the next scan.": "Enregistré pour votre foyer et réutilisé au prochain scan.",
  "A name is required": "Un nom est requis", "Product saved": "Produit enregistré", "Add a photo": "Ajouter une photo", "Package quantity": "Quantité du conditionnement",
  "e.g. 500 for 500 ml": "ex. 500 pour 500 ml", "Aisle": "Rayon", "Save product": "Enregistrer le produit", "Name, brand or barcode": "Nom, marque ou code-barres",
  "Nutri-Score A–B": "Nutri-Score A–B", "No product matches": "Aucun produit trouvé", "Check the spelling, or add it yourself.": "Vérifiez l'orthographe, ou ajoutez-le vous-même.",
  "Create a product": "Créer un produit", "Price history chart": "Graphique de l'historique des prix", "Add a price": "Ajouter un prix", "All stores": "Tous les magasins",
  "since the first reading": "depuis le premier relevé", "Readings": "Relevés", "Price readings": "Relevés de prix", "Unit price": "Prix à l'unité", "Price (€)": "Prix (€)", "Price saved": "Prix enregistré",

  // Listes
  "Shopping lists": "Listes de courses", "New list": "Nouvelle liste", "Active": "Actives", "Archived": "Archivées", "No lists here": "Aucune liste ici",
  "Create a list to start planning your next trip.": "Créez une liste pour préparer vos prochaines courses.", "{{n}} items": "{{n}} articles", "Updated {{d}}": "Mise à jour le {{d}}",
  "Duplicate": "Dupliquer", "Archive": "Archiver", "Restore": "Restaurer", "List duplicated": "Liste dupliquée", "List archived": "Liste archivée", "List restored": "Liste restaurée",
  "List created": "Liste créée", "e.g. Saturday shop": "ex. Courses du samedi", "Share with my household": "Partager avec mon foyer",
  "Shared with your household · live": "Partagée avec votre foyer · en direct", "Start shopping": "Commencer les courses", "Add an item": "Ajouter un article",
  "Add an item…": "Ajouter un article…", "No price": "Pas de prix", "This list is empty": "Cette liste est vide", "Add items by name, or scan products as you go.": "Ajoutez des articles par nom, ou scannez au fil de l'eau.",
  "Estimated total": "Total estimé", "{{a}}/{{b}} items priced": "{{a}}/{{b}} articles chiffrés", "At": "Chez", "Choose a store to see an estimate.": "Choisissez un magasin pour voir une estimation.",
  "Compare stores": "Comparer les magasins", "Choose a store": "Choisir un magasin", "Exit shopping mode": "Quitter le mode courses", "{{done}} of {{total}} in the basket": "{{done}} sur {{total}} dans le panier",
  "In basket": "Dans le panier", "Trip finished": "Courses terminées", "Finish & scan receipt": "Terminer et scanner le ticket", "Update the price": "Mettre à jour le prix",
  "Seen a different price on the shelf? Update it in one tap.": "Un autre prix en rayon ? Mettez-le à jour en un geste.", "Shelf price (€)": "Prix en rayon (€)",
  "Where should you shop?": "Où faire vos courses ?", "Ranked by the final cost of “{{name}}”": "Classés selon le coût final de « {{name}} »", "Rank by": "Classer par",
  "Lowest price": "Prix le plus bas", "Price + distance": "Prix + distance", "{{a}}/{{b}} priced": "{{a}}/{{b}} chiffrés", "{{n}} estimated": "{{n}} estimés",
  "{{n}} items have no price at this store yet: we estimated them from your other stores. Scan or enter prices to make it exact.": "{{n}} articles n'ont pas encore de prix dans ce magasin : nous les avons estimés d'après vos autres magasins. Scannez ou saisissez des prix pour un total exact.",
  "Use this store": "Choisir ce magasin", "Go there": "Y aller",

  // Magasins
  "Add a store": "Ajouter un magasin", "No stores yet": "Aucun magasin", "Add the places you shop to compare prices and sort lists by aisle.": "Ajoutez vos lieux de courses pour comparer les prix et trier les listes par rayon.",
  "Favourite": "Favori", "Locating…": "Localisation…", "You can always edit the details yourself.": "Vous pouvez toujours modifier les informations vous-même.", "Save store": "Enregistrer le magasin",
  "Store added": "Magasin ajouté", "Store updated": "Magasin mis à jour", "Edit aisles": "Modifier les rayons", "Tracked products": "Produits suivis", "Edit store": "Modifier le magasin",
  "Re-detect my position": "Détecter à nouveau ma position", "Aisles": "Rayons", "Order them the way you walk through {{store}}.": "Rangez-les dans l'ordre de votre parcours chez {{store}}.",
  "Move up": "Monter", "Move down": "Descendre", "New aisle": "Nouveau rayon", "Products in this store": "Produits de ce magasin",
  "Products are placed in aisles automatically and remembered per store.": "Les produits sont rangés automatiquement dans les rayons et mémorisés par magasin.", "Save order": "Enregistrer l'ordre", "Aisles saved": "Rayons enregistrés",

  // Stock
  "{{n}} products at home": "{{n}} produits à la maison", "Expiring soon": "Bientôt périmés", "Nothing here": "Rien ici", "Your stock looks healthy for this filter.": "Votre stock est en bonne santé pour ce filtre.",
  "Use one": "En utiliser un", "Add one": "En ajouter un", "Expires": "Expire le", "Expiry date": "Date de péremption", "Minimum before alert": "Minimum avant alerte", "Last price paid": "Dernier prix payé",
  "Movements": "Mouvements", "In stock": "En stock", "Missing": "Manquant", "Fridge": "Réfrigérateur", "Pantry": "Placard",

  // Tickets & dépenses
  "Scan a receipt": "Scanner un ticket", "Prices and stock update automatically. You can correct anything before saving.": "Les prix et le stock se mettent à jour automatiquement. Vous pouvez tout corriger avant d'enregistrer.",
  "Take a photo": "Prendre une photo", "Import an image": "Importer une image", "Lay the receipt flat, in good light, with the whole length visible.": "Posez le ticket à plat, bien éclairé, sur toute sa longueur.",
  "Reading your receipt…": "Lecture du ticket…", "Check your receipt": "Vérifiez votre ticket", "{{n}} lines need a quick look.": "{{n}} lignes à vérifier.", "— Ignore this line —": "— Ignorer cette ligne —",
  "Remove line": "Retirer la ligne", "Discard": "Abandonner", "Confirm & update stock and prices": "Valider et mettre à jour stock et prix", "Prices and stock updated": "Prix et stock mis à jour",
  "November so far": "Novembre jusqu'ici", "This month": "Ce mois-ci", "Last month": "Mois dernier", "of {{b}} € budget": "sur un budget de {{b}} €", "Saved by choosing the right store": "Économisé en choisissant le bon magasin",
  "this quarter": "ce trimestre", "Monthly spending": "Dépenses mensuelles", "Monthly spending chart": "Graphique des dépenses mensuelles", "Budget": "Budget", "Breakdown": "Répartition",

  // Recettes & planning
  "Based on what's in your kitchen": "D'après le contenu de votre cuisine", "New recipe": "Nouvelle recette", "I can cook": "Je peux cuisiner", "All recipes": "Toutes les recettes",
  "Under 20 minutes": "Moins de 20 minutes", "Under 20 min": "Moins de 20 min", "No recipe matches": "Aucune recette ne correspond", "Try another filter, or restock a few basics.": "Essayez un autre filtre, ou réapprovisionnez quelques bases.",
  "{{have}} of {{total}} ingredients at home": "{{have}} ingrédient(s) sur {{total}} à la maison", "Add {{n}} missing to list": "Ajouter les {{n}} manquants à la liste",
  "{{n}} items added to Saturday shop": "{{n}} articles ajoutés à « Courses du samedi »", "Plan this meal": "Planifier ce repas", "I cooked it": "Je l'ai cuisinée",
  "Enjoy! Ingredients removed from stock": "Bon appétit ! Ingrédients retirés du stock", "Recipe saved": "Recette enregistrée", "Recipe name": "Nom de la recette", "Time (min)": "Durée (min)",
  "Add an ingredient": "Ajouter un ingrédient", "Step {{n}}": "Étape {{n}}", "Add a step": "Ajouter une étape", "Save recipe": "Enregistrer la recette", "Utensils saved": "Ustensiles enregistrés",
  "Recipes are filtered to what you can cook.": "Les recettes sont filtrées selon ce que vous pouvez cuisiner.",
  "2 – 8 November": "2 – 8 novembre", "Generate shopping list": "Générer la liste de courses", "9 ingredients added to Saturday shop": "9 ingrédients ajoutés à « Courses du samedi »",
  "Morning": "Matin", "Noon": "Midi", "Evening": "Soir", "Meal": "Repas", "Add a meal": "Ajouter un repas", "{{n}} people": "{{n}} pers.", "From a recipe": "Depuis une recette", "Free text": "Texte libre",
  "Plan for leftovers": "Prévoir des restes", "Extra portions appear in another meal.": "Les portions en plus apparaissent dans un autre repas.", "Repeat every week": "Répéter chaque semaine",
  "1 portion for tomorrow's lunch": "1 portion pour le déjeuner de demain", "Save meal": "Enregistrer le repas", "Meal saved": "Repas enregistré", "Leftover carbonara": "Restes de carbonara",
  "Household habits": "Habitudes du foyer", "The planner and the next-trip suggestion learn from these.": "Le planning et la suggestion de courses s'en inspirent.", "Meals eaten at home": "Repas pris à la maison",
  "Usual shopping days": "Jours de courses habituels", "Average portions per person": "Portions moyennes par personne", "Habits saved": "Habitudes enregistrées",
  "Mon": "Lun", "Tue": "Mar", "Wed": "Mer", "Thu": "Jeu", "Fri": "Ven", "Sat": "Sam", "Sun": "Dim",

  // Réglages, alertes, intégrations
  "Suggested from your stock, planner and prices.": "Suggérées d'après votre stock, votre planning et les prix.", "At {{store}} — save about {{amount}}": "Chez {{store}} — économisez environ {{amount}}",
  "Suggestion": "Suggestion", "Why this day": "Pourquoi ce jour", "Proposed list": "Liste proposée", "Accept": "Accepter", "Adjust the list": "Ajuster la liste", "Not this day": "Pas ce jour-là",
  "Trip accepted · added to your calendar": "Courses acceptées · ajoutées à votre calendrier", "Okay, we'll suggest another day": "D'accord, nous proposerons un autre jour",
  "All quiet": "Tout est calme", "We'll tell you when something needs attention.": "Nous vous préviendrons dès que quelque chose demande votre attention.", "Alert settings": "Réglages des alertes",
  "Expiring products": "Produits bientôt périmés", "Price changes": "Variations de prix", "Next trip reminders": "Rappels de courses",
  "Household and members": "Foyer et membres", "Household details": "Informations du foyer", "People at the table": "Personnes à table", "Invite a member": "Inviter un membre",
  "Send invitation": "Envoyer l'invitation", "Invitation sent": "Invitation envoyée", "Member removed": "Membre retiré", "Remove member": "Retirer le membre",
  "Preferred route app": "Application d'itinéraire préférée", "Ask the system": "Laisser le système choisir", "Your household": "Votre foyer", "Export my data": "Exporter mes données", "Export started": "Export lancé",
  "Integrations": "Intégrations", "Everything is free by default. Add more sources when you need them.": "Tout est gratuit par défaut. Ajoutez des sources quand vous en avez besoin.",
  "Webhooks for low stock and upcoming trips": "Webhooks pour le stock bas et les prochaines courses", "Let your AI assistant read your stock and lists": "Laissez votre assistant IA consulter votre stock et vos listes",
  "Calendar (ICS)": "Calendrier (ICS)", "Subscribe to your shopping trips and meals": "Abonnez-vous à vos courses et à vos repas", "Product sources (tried in order)": "Sources de produits (essayées dans l'ordre)",
  "n8n webhook URL": "URL du webhook n8n", "MCP access token": "Jeton d'accès MCP", "Integration settings saved": "Réglages d'intégration enregistrés", "Manual entry": "Saisie manuelle",

  // Alertes (données)
  "Semi-skimmed milk expires in 2 days": "Le lait demi-écrémé expire dans 2 jours", "Free-range eggs are below your minimum (3/4)": "Les œufs plein air sont sous votre minimum (3/4)",
  "Spaghetti dropped 6% at Marché du Centre": "Les spaghetti ont baissé de 6 % au Marché du Centre", "Suggested next trip: Saturday": "Prochaines courses suggérées : samedi",
  "Eggs and yogurt will run out by Friday": "Œufs et yaourts seront épuisés vendredi", "Your planner needs 3 more dinners": "Votre planning a besoin de 3 dîners de plus",
  "Supermarché Nord is cheaper for 9 of your 15 items": "Supermarché Nord est moins cher pour 9 de vos 15 articles", "Milk expires on Thursday": "Le lait expire jeudi",

  // Données factices : produits, rayons, recettes
  "Semi-skimmed milk": "Lait demi-écrémé", "Spaghetti n°5": "Spaghetti n°5", "Gala apples": "Pommes Gala", "Plain yogurt ×4": "Yaourts nature ×4", "Plain yogurt": "Yaourt nature",
  "Milk chocolate bar": "Tablette de chocolat au lait", "Extra virgin olive oil": "Huile d'olive vierge extra", "Free-range eggs ×6": "Œufs plein air ×6", "Tomatoes": "Tomates",
  "Semi-skimmed milk ×2": "Lait demi-écrémé ×2", "Tomatoes 1 kg": "Tomates 1 kg", "Eggs ×6": "Œufs ×6", "Eggs": "Œufs", "Bacon": "Lard", "Bacon 150 g": "Lard 150 g", "Parmesan": "Parmesan",
  "Parmesan 80 g": "Parmesan 80 g", "Spaghetti": "Spaghetti", "Olive oil": "Huile d'olive", "Grated cheese": "Fromage râpé", "Apple": "Pomme", "Dish sponges": "Éponges", "Burger buns": "Pains à burger",
  "Saturday shop": "Courses du samedi", "Birthday barbecue": "Barbecue d'anniversaire", "Week 43": "Semaine 43", "Fruit & veg": "Fruits et légumes", "Dairy": "Crémerie", "Sweets": "Confiseries",
  "Bakery": "Boulangerie", "Cleaning": "Entretien", "Price updated": "Prix mis à jour", "Milk": "Lait", "Gluten": "Gluten", "Nuts": "Fruits à coque", "Soy": "Soja", "My recipes": "Mes recettes",
  "Spaghetti carbonara": "Spaghetti carbonara", "Tomato & olive oil pasta": "Pâtes tomate et huile d'olive", "Cheese omelette": "Omelette au fromage", "Apple yogurt bowl": "Bol yaourt-pomme",
  "Boil the pasta in salted water.": "Faites cuire les pâtes dans de l'eau salée.", "Fry the bacon until crisp.": "Faites dorer le lard jusqu'à ce qu'il soit croustillant.",
  "Whisk eggs with cheese and pepper.": "Battez les œufs avec le fromage et le poivre.", "Toss everything off the heat so the sauce stays creamy.": "Mélangez le tout hors du feu pour garder la sauce onctueuse.",
  "Boil the pasta.": "Faites cuire les pâtes.", "Warm the tomatoes in olive oil.": "Faites chauffer les tomates dans l'huile d'olive.", "Combine and season.": "Mélangez et assaisonnez.",
  "Beat the eggs.": "Battez les œufs.", "Cook gently in a buttered pan.": "Faites cuire doucement dans une poêle beurrée.", "Fold with cheese.": "Pliez avec le fromage.",
  "Dice the apple.": "Coupez la pomme en dés.", "Layer with yogurt.": "Alternez avec le yaourt.",
  "Large pot": "Grande casserole", "Pan": "Poêle", "Oven": "Four", "Blender": "Mixeur", "Pressure cooker": "Autocuiseur", "Rice cooker": "Cuiseur à riz", "Air fryer": "Friteuse à air",
  "Stand mixer": "Robot pâtissier", "Wok": "Wok", "Steamer": "Cuiseur vapeur",

  // Authentification (câblage API)
  "Signing in…": "Connexion…", "Creating…": "Création…", "Create household": "Créer le foyer", "Create account": "Créer le compte", "Join": "Rejoindre",
  "Enter your name": "Saisissez votre nom", "Set up your household": "Configurez votre foyer", "You'll be the admin. You can invite the others right after.": "Vous serez l'admin. Vous pourrez inviter les autres juste après.",
  "Set up your account in a minute.": "Créez votre compte en une minute.", "Join your household": "Rejoignez votre foyer", "Join {{name}}": "Rejoindre {{name}}",
  "Checking your invitation…": "Vérification de l'invitation…", "We couldn't use this invitation.": "Cette invitation n'est pas utilisable.",
  "Ask your household admin for a new invitation link.": "Demandez un nouveau lien d'invitation à l'admin de votre foyer.",
  "Sign-up is by invitation only. Ask your household admin for an invitation link.": "L'inscription se fait uniquement sur invitation. Demandez un lien à l'admin de votre foyer.",
  "Open the link your admin sent you to create your account.": "Ouvrez le lien envoyé par votre admin pour créer votre compte.",
  "Something went wrong. Please try again.": "Une erreur est survenue. Veuillez réessayer.", "Network error. Check your connection.": "Erreur réseau. Vérifiez votre connexion.",
  // Messages du serveur
  "Incorrect email or password.": "E-mail ou mot de passe incorrect.", "Too many attempts. Try again in a few minutes.": "Trop de tentatives. Réessayez dans quelques minutes.",
  "This invitation is invalid or has expired.": "Cette invitation est invalide ou a expiré.", "An account already exists for this email.": "Un compte existe déjà pour cet e-mail.",
  "Sign-up is by invitation only. Ask your household admin.": "L'inscription se fait uniquement sur invitation. Demandez à l'admin de votre foyer.",
  "This password is not strong enough.": "Ce mot de passe n'est pas assez solide.", "Enter a valid email address.": "Saisissez une adresse e-mail valide.",

  // Onboarding / invitations
  "Skip for now": "Passer pour l'instant", "Invitation link": "Lien d'invitation", "Copy link": "Copier le lien", "Link copied": "Lien copié",
  "Couldn't copy automatically — select the link and copy it.": "Copie automatique impossible — sélectionnez le lien et copiez-le.",
  "They'll share lists, stock and planning with you. You'll get a link to send them.": "Ils partageront listes, stock et planning avec vous. Vous obtiendrez un lien à leur envoyer.",
  "Send them this link — it's shown only once.": "Envoyez-leur ce lien — il n'est affiché qu'une seule fois.",
  "This person already has an account.": "Cette personne a déjà un compte.", "Server error": "Erreur du serveur",

  // Page Foyer
  "We couldn't load your household": "Impossible de charger votre foyer", "Role of {{name}}": "Rôle de {{name}}", "Remove {{name}}": "Retirer {{name}}", "Remove {{name}}?": "Retirer {{name}} ?",
  "They'll lose access to your household's lists, stock and planning.": "Cette personne perdra l'accès aux listes, au stock et au planning de votre foyer.",
  "Pending invitations": "Invitations en attente", "Revoke invitation for {{email}}": "Révoquer l'invitation de {{email}}", "Create invitation": "Créer l'invitation", "Done": "Terminé",
  "Enter a number between 1 and 20": "Saisissez un nombre entre 1 et 20", "The household needs at least one admin.": "Le foyer doit garder au moins un admin.",
  "You can't remove yourself.": "Vous ne pouvez pas vous retirer vous-même.", "Admins only.": "Réservé aux admins.", "Member not found.": "Membre introuvable.",
  "Invitation not found.": "Invitation introuvable.", "Unknown role.": "Rôle inconnu.", "A name is required.": "Un nom est requis.", "No household.": "Aucun foyer.",

  // Réglages / compte
  "Profile": "Profil", "Save profile": "Enregistrer le profil", "Profile saved": "Profil enregistré", "Appearance & preferences": "Apparence et préférences",
  "Theme and route app are saved on this device only.": "Le thème et l'application d'itinéraire sont enregistrés sur cet appareil uniquement.",
  "Current password": "Mot de passe actuel", "New password": "Nouveau mot de passe", "Confirm new password": "Confirmer le nouveau mot de passe", "Change password": "Changer le mot de passe",
  "Password updated": "Mot de passe mis à jour", "The passwords don't match": "Les mots de passe ne correspondent pas", "Enter your current password": "Saisissez votre mot de passe actuel",
  "Current password is incorrect.": "Le mot de passe actuel est incorrect.", "Unsupported language.": "Langue non prise en charge.",
};
