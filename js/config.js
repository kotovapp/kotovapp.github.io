// Sovelluksen tallennustila.
//
// Oletuksena demo toimii kokonaan selaimessa (localStorage) kuvitteellisella esimerkkidatalla,
// jotta jokainen kokeilija saa oman, siistin ympäristönsä eikä kenenkään muutokset näy muille.
//
// Supabase-tallennuksen voi kokeilla lisäämällä osoitteeseen ?tila=supabase.
// Supabase-projekti on erillinen demoympäristö, jossa ei ole oikeita tietoja.

export const SUPABASE_URL = "https://psmaqapcyikffwumywcp.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_2SWwWw-50N2r_PHJtYsuFA_nHeBwRPg";

const params = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();

export const DATA_MODE = params.get("tila") === "supabase" && SUPABASE_URL && SUPABASE_ANON_KEY ? "supabase" : "demo";
