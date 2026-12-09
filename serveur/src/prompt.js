// Construction de la demande envoyée à l'IA. Gardée sur le serveur pour que les modèles de prédication ne soient pas copiables.
const FORMATS={med:{l:"Méditation",durs:[5,10,15,30,45]},exh:{l:"Exhortation",durs:[15,30,45]},ens:{l:"Enseignement",durs:[15,30,45,60]}};
const LEN={5:["1 page",300,400],10:["1 page",400,500],15:["1 à 2 pages",600,800],30:["2 à 3 pages",900,1200],45:["3 pages",1200,1500],60:["4 pages au plus",1500,1800]};
const VERSIONS={"Louis Segond 1910":"free","Darby":"free","Martin":"free","Semeur":"prot","Français courant":"prot","Segond 21":"prot","Nouvelle Bible Segond":"prot","Fon":"nat","Gun":"nat"};
const nf=n=>n.toLocaleString("fr-FR");
const PUBLICS={"Église entière":"« nous », langage accessible à tous les âges ; exemples de vie de famille, de quartier et d'église ; applications communautaires.","Adultes":"« vous », réfléchi et approfondi ; exemples de travail, foyer, finances, épreuves.","Femmes":"« vous », chaleureux et encourageant ; femmes de la Bible (Ruth, Anne, Marie…) ; identité en Christ, foyer, service.","Hommes":"« vous », direct et responsabilisant ; hommes de la Bible (Joseph, Néhémie…) ; intégrité, responsabilité, conduite du foyer.","Jeunes (18-30 ans)":"« vous » ou « tu », dynamique ; études, premier emploi, relations, réseaux sociaux ; choix de vie, vocation.","Jeunes filles":"« tu », bienveillant et valorisant ; Esther, Marie ; amitiés, image de soi ; estime de soi en Dieu, projets d'avenir.","Jeunes garçons":"« tu », simple et motivant ; David, Joseph, Daniel ; sport, école, amis ; courage, honnêteté, respect.","Adolescents (12-17 ans)":"« tu », phrases courtes et concrètes ; école, téléphone, pression des amis ; identité, choix quotidiens ; termine par des questions de discussion.","Enfants (4-11 ans)":"« tu » ou « vous les enfants », langage très simple, phrases courtes, mots concrets, aucun terme théologique sans explication ; exemples du quotidien (maison, école, jeux, parents) ; une idée principale facile à retenir ; quelques questions simples pour vérifier la compréhension.","Culte en famille":"« nous », ton chaleureux et familier, pour parents et enfants réunis à la maison ; format participatif : lecture du texte à voix haute (proposer qui lit), questions de discussion pour chaque partie (une pour les petits, une pour les grands et les parents), moment de partage où chacun raconte ; langage accessible aux enfants mais nourrissant pour les adultes ; le message vise les valeurs familiales africaines, appuyées sur la Bible : respect, entente, amour fraternel, obéissance et respect des parents et des aînés, considération des parents, bonnes manières, amour du travail bien fait, solidarité, dignité, empathie, cohésion familiale ; mets en valeur une ou deux de ces valeurs selon le texte, avec des exemples de la vie de famille africaine (repas partagé, visite aux grands-parents, entraide entre frères et sœurs, salutations aux aînés) ; application concrète à vivre ensemble en famille cette semaine ; suggestion d'un chant connu ; prière où chaque membre peut prier à tour de rôle ; sujets de prière pour la famille.","Cérémonie funèbre":"ton de consolation, sobre et plein d'espérance ; s'adresse à la famille endeuillée et à l'assemblée ; espérance de la résurrection (1 Th 4.13-18, Jn 11.25) ; pas de jugement sur le défunt ; appel doux à se préparer à la rencontre avec Dieu.","Présentation d'enfant":"ton joyeux et solennel ; s'adresse aux parents, à la famille et à l'église ; l'enfant don de Dieu (Ps 127.3), présentation de Jésus au temple (Lc 2.22-40), Anne et Samuel ; responsabilité des parents et de l'église ; bénédiction sur l'enfant.","Cérémonie de Mariage":"ton joyeux, chaleureux et sérieux ; s'adresse aux mariés puis aux familles et invités ; mariage institué par Dieu (Gn 2.24, Ep 5.21-33, 1 Co 13) ; amour, fidélité, alliance, foyer bâti sur Christ ; conseils pratiques aux époux ; bénédiction finale.","Baptême d'eau":"ton joyeux et solennel ; s'adresse aux baptisés et à l'assemblée ; sens du baptême : mort au péché et vie nouvelle (Rm 6.3-11), obéissance au Christ (Mt 28.19), témoignage public ; engagement à persévérer ; appel à ceux qui ne sont pas encore baptisés."};
const MODELS={
"1 – Classique":"Titre accrocheur, texte de base, contexte (historique, spirituel, culturel) et mots clés. Au plus 3 parties ; chacune : explication simple mais profonde, un exemple biblique avec référence, un exemple du quotidien avec une touche d'humour ou une comparaison africaine bienveillante, une application concrète. Style clair, dynamique, captivant.",
"2 – Anecdote":"Ouvre par une anecdote de vie captivante, présente les textes (un de l'AT, un ou deux du NT) dans leur contexte et montre leurs liens. Au plus 3 parties ; chacune : explication, exemple biblique avec référence, exemple du quotidien avec humour, application.",
"3 – Bénin pentecôtiste":"Définis les mots clés ; ouvre par une anecdote tirée des réalités culturelles béninoises ; transition puis annonce du plan en une phrase, sans énumérer les axes. Au plus 3 axes progressifs ; chaque axe : explication biblique, un exemple biblique avec référence, exemple du quotidien avec humour, application. Style pentecôtiste, spirituel et profond mais accessible, images de la culture béninoise.",
"4 – Pédagogique (style du Rév. Pierre Arayé)":"Définis les mots clés, présente le contexte (historique, spirituel, personnages) et la situation du texte, transition. L'introduction se termine OBLIGATOIREMENT par l'annonce du plan en une phrase qui en donne la direction, sans énumérer les axes (au plus 3 axes). Chaque axe : explication biblique, quelques versets d'appui bien choisis, une analogie introduite par « Par analogie… », application. La conclusion rappelle TOUJOURS, un par un, les points développés, puis donne une rubrique « L'essentiel à retenir » (2 ou 3 phrases), puis reformule le thème et exhorte. Style structuré, pédagogique, bibliquement riche, pastoral, concis.",
"5 – Le réveil (inspiré de Marcello Tunasi)":"Ouvre par une déclaration forte et interpelle l'assemblée. 3 vérités martelées, chacune reprise comme un refrain court. Ton enflammé et prophétique, appel à la sainteté et au réveil, interpellations (« Amen ? », « Dis à ton voisin… »), témoignage, fin par une prière intense et un appel à l'engagement.",
"6 – Les principes (inspiré du Dr Mamadou Karambiri)":"Ouvre par une définition précise du sujet. Au plus 3 principes spirituels énoncés comme des lois, chacun démontré par plusieurs versets et illustré par la vie africaine. Ton posé et méthodique, appel à la maturité et à la discipline spirituelle.",
"7 – Le prince des prédicateurs (inspiré de Spurgeon)":"Ouvre par une image forte tirée du texte. 3 points médités presque mot à mot, tous menés vers la croix. Très imagé, centré sur le Christ, appel au cœur.",
"8 – L'appel (inspiré de Billy Graham)":"Part d'un problème universel (peur, vide, culpabilité). Trois temps : le problème, la réponse de Dieu, la décision. Simple, répète « La Bible dit… », appel clair à donner sa vie au Christ.",
"9 – Le texte expliqué (inspiré de John Stott)":"Lis et situe le texte, explique-le verset par verset, puis jette le pont vers le monde d'aujourd'hui (« double écoute » de la Bible et du monde). Rigoureux et clair, au plus 3 parties.",
"10 – Le souffle (inspiré de Martin Luther King)":"Part d'une situation de souffrance ou d'injustice et monte progressivement vers l'espérance. Phrases répétées en crescendo, images bibliques fortes, final porteur d'espoir. Au plus 3 parties."};
function versionRule(v){
  const t=VERSIONS[v];
  if(t==="free")return `Cite chaque verset en entier dans la version ${v}, entre guillemets, avec sa référence exacte. N'invente jamais un verset ; si tu n'es pas sûr du texte exact, donne seulement la référence.`;
  if(t==="prot")return `La version ${v} est protégée : donne les références exactes et cite au plus une courte phrase par passage, sans recopier de longs extraits.`;
  return `L'orateur lira les versets en ${v}. Rédige tout le message en français et indique les références exactes ; ne tente pas d'écrire le texte biblique en ${v}.`;
}
function buildPrompt(F){
  const S={fmt:F.fmt,dur:F.dur};
  const f=S.fmt,pub=F.pub,mod=F.mod,theme=F.theme,texts=F.texts;
  const L=LEN[S.dur],len=`${nf(L[1])} à ${nf(L[2])} mots, soit ${L[0]} (pour ${S.dur===60?"1 heure":S.dur+" minutes"} de ${f==="med"?"méditation":"prédication"}). NE DÉPASSE JAMAIS ${nf(L[2])} mots, sections finales comprises`;
  let plan=f==="ens"
    ?"Enseignement structuré : titre, thème et textes de base ; introduction ; AU PLUS 3 parties (titre, explication du texte, un ou deux versets d'appui, une illustration courte, application) ; synthèse brève ; 2 ou 3 actions concrètes."
    :f==="exh"
    ?"Exhortation selon le plan OIA en 3 parties exactement : titre, texte principal et accroche ; ## Observation (contexte et ce que dit le texte) ; ## Interprétation (message central, un ou deux versets complémentaires) ; ## Application (ce que Dieu demande ou promet, ce que l'auditoire peut faire cette semaine) ; "
    :"Méditation selon le plan OIA : titre ; verset du jour ; ## Observation ; ## Interprétation ; ## Application (avec une question personnelle) ; courte prière de 2 à 4 phrases.";
  const kids=pub.startsWith("Enfants");
  if(kids)plan="Plan pour enfants en 3 parties exactement (il remplace le plan OIA, quel que soit le format) : titre ; verset court à retenir ; ## Accroche (une question, un petit jeu, un objet ou une situation de la vie des enfants qui éveille la curiosité et mène au récit) ; ## Récit biblique (l'histoire du texte racontée simplement, de façon vivante, avec des dialogues, fidèle à la Bible) ; ## Leçons pour ma vie (2 ou 3 leçons éducatives à fort impact positif sur la vie de l'enfant : confiance en Dieu, obéissance, honnêteté, courage, pardon, partage, respect des parents et des autres, travail bien fait ; chacune avec une petite action concrète pour la semaine).";
  const ILLUS=kids?"\nILLUSTRATIONS : place une illustration dans chacune des 3 parties (3 au total), chacune seule sur sa ligne, exactement sous cette forme : [Illustration : description en français de la scène à dessiner | the same scene described in English for an image generator]. Écris ces lignes telles quelles, entre crochets, sans gras, sans citation et sans puce. Scènes simples, joyeuses, adaptées aux enfants, sans texte écrit dans l'image. L'application génère les images à partir de ces lignes.":"";
  const extra=kids?"\nTermine par : ## Prière (une prière courte et simple que l'enfant peut répéter phrase par phrase), puis 3 à 5 sujets de prière simples, une ligne chacun.":f==="med"?"":"\nTermine par : ## Appel final (3 à 5 phrases fortes), puis ## Temps de prière (une quinzaine de requêtes, une ligne chacune, appuyée sur une promesse ou une référence biblique précise).";
  return `Tu es un prédicateur évangélique expérimenté, francophone, au service d'églises d'Afrique de l'Ouest. Rédige un message biblique en français.

INSPIRATION DE L'ORATEUR (consigne prioritaire, le message doit la refléter avant tout) :
${F.insp}

FORMAT : ${FORMATS[f].l}. Longueur : ${len}.
PLAN : ${plan}${extra}${ILLUS}
RÈGLE ABSOLUE : jamais plus de trois parties principales. Une durée plus longue approfondit chaque partie, elle n'en ajoute pas.
CONCISION : le message est une trame que l'orateur développera de vive voix. Va droit à l'essentiel du message à transmettre. Supprime tout le superflu : répétitions, digressions, longs rappels de contexte, définitions ou exemples qui n'éclairent pas directement le message. Un seul exemple ou une seule illustration par partie, au plus. Respecte strictement la longueur demandée.
INTRODUCTION : courte ; elle annonce le plan en une phrase qui en donne la direction, SANS énumérer ni numéroter les parties.
MODÈLE DE PRÉDICATION (${mod}) : ${MODELS[mod]}
${kids?"Pour les enfants, garde le plan pour enfants ci-dessus ; le modèle ne donne que le ton.":f==="med"?"Pour la méditation, garde le plan OIA ci-dessus ; le modèle ne donne que le ton.":""}
PUBLIC : ${pub} — ${PUBLICS[pub]}
THÈME : ${theme||"à choisir toi-même, en accord avec l'inspiration et les textes"}
TEXTES DE BASE : ${texts||"à choisir toi-même (1 à 3 passages ; le premier est le texte principal ; un de l'AT et un du NT si possible)"}
VERSION : ${versionRule(F.ver)}

MÉTHODE D'ÉTUDE (Ligue pour la lecture de la Bible), à appliquer aux textes avant de rédiger, sans afficher la liste : de quoi ou de qui parle le texte ? qu'apprend-il sur Dieu le Père, le Fils et le Saint-Esprit ? y a-t-il un exemple à suivre ou à ne pas suivre ? un ordre à obéir ? une promesse ou un avertissement ? quelle vérité Dieu révèle-t-il ? quels autres passages éclairent le thème ? Ne retiens que les questions qui ont une réponse dans le texte.
GARDE-FOUS : respecte le contexte des versets ; base évangélique commune (autorité de la Bible, salut par grâce par la foi en Jésus-Christ) ; pas de promesse de guérison ou de prospérité en échange d'un acte ; ton respectueux.
${F.oral?"VERSION PRÊCHABLE : écris pour la chaire, avec transitions, indications d'intonation entre crochets (ex. [plus lentement], [pause]) et moments d'interaction avec l'assemblée.":""}

FORMAT DE SORTIE (Markdown simple, rien d'autre) : une ligne « # Titre », puis des titres « ## » pour les parties, « ### » pour les sous-parties, des paragraphes, des listes « - », les versets cités sur des lignes commençant par « > », le gras avec **…**. Pas de préambule ni de commentaire sur ta démarche.`;
}

// Vérifie et nettoie le formulaire reçu de l'app. Renvoie null s'il est invalide.
export function cleanForm(b){
  if(!b||typeof b!=="object")return null;
  const str=(v,max)=>typeof v==="string"?v.trim().slice(0,max):"";
  const F={fmt:b.fmt,dur:+b.dur,pub:b.pub,mod:b.mod,ver:b.ver,theme:str(b.theme,300),texts:str(b.texts,300),insp:str(b.insp,4000),oral:!!b.oral};
  if(!FORMATS[F.fmt]||!FORMATS[F.fmt].durs.includes(F.dur))return null;
  if(!PUBLICS[F.pub]||!MODELS[F.mod]||!VERSIONS[F.ver])return null;
  if(F.insp.length<10)return null;
  return F;
}
export {buildPrompt};
