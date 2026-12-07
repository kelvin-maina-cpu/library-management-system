import * as bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const catalog: Record<
  string,
  { description: string; books: [string, string, string, number, string][] }
> = {
  'Science Fiction': {
    description: 'Speculative fiction about science and the future.',
    books: [
      ['Dune', 'Frank Herbert', '9780441172719', 1965, 'A young nobleman navigates political conflict and survival on the desert planet Arrakis.'],
      ['Neuromancer', 'William Gibson', '9780441569595', 1984, 'A former computer hacker is drawn into a dangerous attempt to breach a powerful artificial intelligence.'],
      ['The Left Hand of Darkness', 'Ursula K. Le Guin', '9780441478125', 1969, 'An envoy travels to the winter world of Gethen to build an alliance across cultures.'],
      ['Foundation', 'Isaac Asimov', '9780553293357', 1951, 'A mathematician develops a plan to preserve knowledge through the fall of a galactic empire.'],
    ],
  },
  Fantasy: {
    description: 'Stories set in magical or imaginary worlds.',
    books: [
      ['The Hobbit', 'J.R.R. Tolkien', '9780547928227', 1937, 'Bilbo Baggins leaves his quiet home on an adventure with a company of dwarves.'],
      ['A Wizard of Earthsea', 'Ursula K. Le Guin', '9780547722023', 1968, 'A gifted young wizard learns that power requires balance and responsibility.'],
      ['The Name of the Wind', 'Patrick Rothfuss', '9780756404079', 2007, 'A gifted musician recounts the events that shaped his life as a legendary figure.'],
      ['Mistborn', 'Brandon Sanderson', '9780765311788', 2006, 'A crew of rebels plans an uprising against an immortal ruler in a world of ash.'],
    ],
  },
  Mystery: {
    description: 'Crime, detection and suspense.',
    books: [
      ['And Then There Were None', 'Agatha Christie', '9780062073488', 1939, 'Ten guests are invited to an isolated island, where a series of deaths echoes a nursery rhyme.'],
      ['The Hound of the Baskervilles', 'Arthur Conan Doyle', '9780451528018', 1902, 'Sherlock Holmes investigates a family curse and a mysterious death on the Devon moors.'],
      ['The Big Sleep', 'Raymond Chandler', '9780394758282', 1939, 'Private detective Philip Marlowe is hired to untangle a wealthy family’s secrets.'],
      ['Gone Girl', 'Gillian Flynn', '9780307588371', 2012, 'A missing-person investigation reveals conflicting accounts of a troubled marriage.'],
    ],
  },
  'Non-Fiction': {
    description: 'Factual books on history, science and society.',
    books: [
      ['Sapiens', 'Yuval Noah Harari', '9780062316097', 2011, 'An overview of human history, from early societies to modern scientific and political systems.'],
      ['A Brief History of Time', 'Stephen Hawking', '9780553380163', 1988, 'An accessible introduction to cosmology, black holes, and the nature of time.'],
      ['The Selfish Gene', 'Richard Dawkins', '9780198788607', 1976, 'An evolutionary biology account that examines natural selection from the gene’s perspective.'],
      ['Educated', 'Tara Westover', '9780399590504', 2018, 'A memoir about a young woman’s pursuit of education and independence.'],
    ],
  },
};

const spaces = [
  { id: 'reading-room-a', name: 'Reading Room A — silent study', capacity: 24 },
  { id: 'study-room-b', name: 'Study Room B — group work', capacity: 8 },
  { id: 'media-lab', name: 'Media Lab — audio & video', capacity: 6 },
  { id: 'quiet-booth', name: 'Quiet Booth — calls & focus', capacity: 1 },
];

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Set ${name} before running the database seed`);
  }
  return value;
}

async function main() {
  const librarian = {
    email: requiredEnv('LIBRARIAN_EMAIL'),
    name: process.env.LIBRARIAN_NAME?.trim() || 'Head Librarian',
    password: requiredEnv('LIBRARIAN_PASSWORD'),
  };
  const patron = {
    email: requiredEnv('PATRON_EMAIL'),
    name: process.env.PATRON_NAME?.trim() || 'Library Patron',
    password: requiredEnv('PATRON_PASSWORD'),
  };

  for (const [name, { description, books }] of Object.entries(catalog)) {
    const genre = await prisma.genre.upsert({
      where: { name },
      update: {},
      create: { name, description },
    });

    for (const [title, author, isbn, publishedYear, bookDescription] of books) {
      await prisma.book.upsert({
        where: { isbn },
        update: { title, author, publishedYear, description: bookDescription, genreId: genre.id },
        create: {
          title,
          author,
          isbn,
          publishedYear,
          description: bookDescription,
          totalCopies: 3,
          availableCopies: 3,
          genreId: genre.id,
        },
      });
    }
  }

  for (const [account, role] of [
    [librarian, 'LIBRARIAN'],
    [patron, 'PATRON'],
  ] as const) {
    await prisma.user.upsert({
      where: { email: account.email },
      update: {
        name: account.name,
        password: await bcrypt.hash(account.password, 10),
        role,
      },
      create: {
        email: account.email,
        name: account.name,
        password: await bcrypt.hash(account.password, 10),
        role,
      },
    });
  }

  for (const space of spaces) {
    await prisma.space.upsert({
      where: { id: space.id },
      update: {},
      create: space,
    });
  }

  console.log(
    `Seeded ${await prisma.genre.count()} genres, ${await prisma.book.count()} books and ${await prisma.space.count()} spaces.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());