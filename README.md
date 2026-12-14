# Zondagsschoolbeheer

Nederlandstalige webapp voor kindgegevens, klassen, aanwezigheid, seizoensplanning, uitnodigingen, lesmateriaal en leerkrachtentaken.

## Techniek

- Next.js en React, klaar voor Vercel
- Supabase Auth en PostgreSQL
- Eén seizoenskalender voor beide scholen
- Avery L7160-uitnodigingen (21 labels op een A4-vel)

## Lokaal starten

1. Installeer Node.js. Gebruik in Windows PowerShell zo nodig `npm.cmd install --global pnpm` om pnpm te installeren.
2. Kopieer `.env.example` naar `.env.local` en vul de Supabase URL en publishable key in.
3. Voer `pnpm.cmd install` en daarna `pnpm.cmd dev` uit in PowerShell.
4. Open `http://localhost:3000`.

De Supabase databasebasis is aangemaakt in het project `zbbojkzsnfalchnyynpq` (Zondagsschoolurk). De SQL staat ook in `supabase/migrations/`.

Volg voor de eerste beheerder en de inrichting de stappen in [supabase/SETUP.md](supabase/SETUP.md).

## Gebruikers

Er is geen openbare registratie. Maak het eerste account aan vanuit Supabase Auth. De profieltrigger maakt het account inactief aan. Activeer daarna de eerste beheerder in de Supabase SQL-editor, bijvoorbeeld met `update public.profiles set role = 'admin', is_active = true where email = 'beheerder@voorbeeld.nl';`. Maak leerkrachtaccounts ook via Auth aan en activeer hun profielen daar met een beheerdersquery. Beheerders kunnen daarna in **Beheerinrichting** scholen, straatindeling, groepen, leerkrachttoewijzingen, seizoenen en zondagen toevoegen.

Telefoonnummers zijn alleen beschikbaar voor geauthenticeerde medewerkers. Row Level Security beperkt leerkrachten tot hun eigen klassen en kinderen in die klassen. De klasworkflow gebruikt de kinderdirectory-zoekfunctie, slaat indelingen en aanwezigheid op in Supabase en hanteert 30 september als leeftijdspeildatum. De database ondersteunt beheer door beheerders; de gemeentebrede beheerpagina ontbreekt nog.

## Microsoft OneDrive

Voor de directe OneDrive-koppeling is een Microsoft Entra-appregistratie nodig. Vul daarna de `MICROSOFT_*`-omgevingsvariabelen op de server in. De app gebruikt Microsoft Graph om de lesmappen per groep te koppelen.

## Vercel en domein

Koppel de gekozen GitHub-repository aan Vercel, voeg de Supabase-omgevingsvariabelen toe en wijs daarna `degraafurk.nl` in Vercel toe. Configureer het domein pas nadat de juiste repository en Vercel-app zijn gekoppeld.

## Huidige status

De login, afgeschermde accounts, klassen met of zonder letteraanduiding (zoals 3, 3a/3b/3c), klasindeling, kind toevoegen, wekelijkse presentieregistratie en basisbeheerinrichting zijn aangesloten op Supabase. De eerste beheerder en leerkrachtaccounts moeten nog via Supabase Auth worden aangemaakt en geactiveerd. Nog niet aangesloten: gemeentebrede kindimport en correcties, Excel-import, Avery L7160-PDF, uitnodigingen, statistieken, takenrooster, OneDrive-koppeling, links, bestuur en overige beheerfuncties. Gebruik de app daarom nog niet als enige bron voor actuele organisatiegegevens.

