import "./env";
import { db, pool, schema } from "../src/db";

type Row = [slug: string, en: string, fr: string, den: string, dfr: string, keywords: string];
/** The starting areas of expertise. Administrators change them later under Administration, Categories. */
export const CATEGORIES: Row[] = [
  ["career", "Career", "Carrière", "Job search, interviews and professional growth", "Recherche d’emploi, entretiens et évolution professionnelle", "job,jobs,cv,resume,interview,promotion,salary,career change,emploi,travail,entretien,salaire,reconversion,stage,internship,linkedin"],
  ["business", "Business", "Entrepreneuriat", "Starting, running and growing a company", "Créer, gérer et développer une entreprise", "business,startup,company,entrepreneur,marketing,sales,customers,bakery,shop,entreprise,commerce,vente,clients,boutique,boulangerie,lancer,pricing,strategy,strategie"],
  ["construction", "Engineering and construction", "Ingénierie et construction", "Building, civil works, energy and site management", "Bâtiment, génie civil, énergie et gestion de chantier", "engineering,construction,building,civil,architect,house,site,electricity,solar,ingenierie,batiment,chantier,maison,genie,architecte,electricite,solaire,btp,plumbing,plomberie"],
  ["education", "Education", "Éducation", "Studies, exams, teaching and scholarships", "Études, examens, enseignement et bourses", "study,studies,school,university,exam,scholarship,teaching,thesis,etudes,ecole,universite,examen,bourse,enseignement,memoire,orientation,homework"],
  ["technology", "Technology", "Technologie", "Software, data, design and digital tools", "Logiciel, données, design et outils numériques", "software,programming,code,coding,website,app,data,developer,python,javascript,design,logiciel,programmation,site,application,donnees,developpeur,informatique,cloud,cybersecurity"],
  ["finance", "Finance", "Finance", "Budgets, accounting, saving and funding", "Budget, comptabilité, épargne et financement", "money,budget,accounting,tax,saving,loan,funding,cash flow,bookkeeping,argent,comptabilite,impot,epargne,pret,financement,tresorerie,investment,investissement"],
  ["personal-development", "Personal development", "Développement personnel", "Habits, confidence, public speaking and leadership", "Habitudes, confiance, prise de parole et leadership", "confidence,habits,productivity,public speaking,leadership,motivation,confiance,habitudes,productivite,prise de parole,organisation,time management"],
  ["family", "Relationships and family", "Relations et famille", "Parenting, couples and communication", "Parentalité, couple et communication", "family,parenting,children,marriage,couple,relationship,famille,enfants,mariage,parents,relation,communication"],
  ["wellness", "Health and wellness education", "Éducation santé et bien-être", "Nutrition, fitness and healthy routines. Not medical care", "Nutrition, sport et habitudes saines. Pas de soins médicaux", "health,wellness,nutrition,fitness,sport,sleep,stress,diet,sante,bien-etre,sommeil,regime,alimentation,running"],
  ["travel", "Travel and living abroad", "Voyage et expatriation", "Trips, relocation and settling in a new country", "Voyages, installation et vie dans un nouveau pays", "travel,trip,visa,relocation,abroad,moving,expat,voyage,demenagement,etranger,expatriation,sejour,immigration"],
];
export async function seedCategories() {
  await db.insert(schema.expertiseCategories).values(CATEGORIES.map(([slug, en, fr, den, dfr, k], i) => ({ slug, name: { en, fr }, description: { en: den, fr: dfr }, keywords: k.split(","), sortOrder: (i + 1) * 10 }))).onConflictDoNothing();
}
if (process.argv[1]?.endsWith("seed-categories.ts")) seedCategories().then(async () => { console.log("Categories are in place."); await pool().end(); }).catch((e) => { console.error(e); process.exit(1); });
