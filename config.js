// ---------------------------------------------------------------------
//  App settings â€“ the only file you need to edit.
//
//  Leave supabaseUrl / supabaseAnonKey empty to run in DEMO MODE
//  (made-up sample data, stored only in your browser).
//
//  To go live: Supabase â†’ Project Settings â†’ API, copy the
//  "Project URL" and the "anon public" key into the two fields below.
//  The anon key is designed to be public â€“ it is safe in GitHub.
//  NEVER put the "service_role" key in this file.
// ---------------------------------------------------------------------
export const CONFIG = {
  clubName: 'Player Hub',
  clubTagline: 'Performance',
  logoUrl: '',            // e.g. 'assets/crest.png' â€“ add the image to the repo

  supabaseUrl: 'https://fetozxwragtcydrxqize.supabase.co',
  supabaseAnonKey: 'sb_publishable_1rrJFZedieScsMRy9Usbhg_53OovIFV',

  forceDemo: false,       // true = always show demo mode, even with keys set
};
