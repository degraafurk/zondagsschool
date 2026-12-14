# Eerste inrichting

De eerste beheerder wordt eenmalig via Supabase aangemaakt. Daarna kan die beheerder de basisinrichting vanuit de app doen.

## Eerste beheerder

1. Open in Supabase het project **Zondagsschoolurk** en ga naar **Authentication → Users**.
2. Kies **Add user → Create new user** en maak het beheeraccount aan.
3. Open de **SQL Editor** en voer uit met het e-mailadres van dat account:

   ```sql
   update public.profiles
   set role = 'admin', is_active = true
   where email = 'beheerder@jouwdomein.nl';
   ```

4. Start de app en meld aan via `/login`.
5. Open **Beheerinrichting** en voeg de twee scholen, straatindeling, parallelklassen (zoals 3a, 3b, 4a), het actieve seizoen en de zondagsschooldata toe.
6. Maak daarna via **Authentication → Users → Invite user** accounts voor leerkrachten. Activeer elk profiel in de SQL Editor:

   ```sql
   update public.profiles
   set is_active = true
   where email = 'leerkracht@jouwdomein.nl' and role = 'teacher';
   ```

7. Open in de app **Beheerinrichting → Leerkrachten** en wijs elke leerkracht aan de juiste klas toe. Wijs minimaal twee leerkrachten per groep toe.

## Lokaal

Zorg dat `.env.local` de Supabase project-URL en de publishable key bevat. Start in PowerShell met `pnpm.cmd dev` en open `http://localhost:3000`.

## Voor echte persoonsgegevens

Controleer eerst de rollen en school-/straatindeling. Leerkrachten zien alleen de klas die aan hun account is toegewezen. De gemeentebrede kindimport, beheer van correcties, Excel-import en export, uitnodigingslabels, statistieken, takenrooster, OneDrive, links en bestuursschermen zijn nog niet gebouwd. Houd daarom de bestaande officiële administratie aan totdat die onderdelen zijn aangesloten.
