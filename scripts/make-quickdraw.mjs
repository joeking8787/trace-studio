// Builds public/quickdraw/*.json from Google's Quick, Draw! dataset (CC BY 4.0).
//
// The dataset can't be used straight from the iPad: each category is a ~75 MB
// file and Google's bucket sends no CORS header. So this script reads just the
// start of each kid-friendly category, keeps a few doodles the game recognised,
// and writes small files that ship with the app.
//
//   npm run quickdraw            (behind a proxy on Node 22: NODE_USE_ENV_PROXY=1 npm run quickdraw)
//
// Review the new doodles by eye before committing: they were drawn by the public.
import { mkdir, writeFile } from 'node:fs/promises';

const PER_CATEGORY = 8;
const BYTES = 400_000; // the start of each file holds plenty of drawings
const BASE = 'https://storage.googleapis.com/quickdraw_dataset/full/simplified/';

// Only categories that suit young children. Weapons, body parts, alcohol,
// hospitals, jails and the like are left out on purpose.
export const CATEGORIES = `airplane|alarm clock|ambulance|angel|ant|apple|backpack|banana|barn|baseball|basket|basketball|bat|bathtub|beach|bear|bed|bee|bench|bicycle|binoculars|bird|birthday cake|blackberry|blueberry|book|bowtie|bracelet|bread|bridge|broccoli|broom|bucket|bulldozer|bus|bush|butterfly|cactus|cake|camel|camera|candle|canoe|car|carrot|castle|cat|cello|chair|circle|clock|cloud|coffee cup|compass|cookie|couch|cow|crab|crayon|crocodile|crown|cruise ship|cup|diamond|dog|dolphin|donut|door|dragon|drums|duck|elephant|envelope|eraser|eyeglasses|face|feather|fence|fire hydrant|firetruck|fish|flamingo|flip flops|flower|flying saucer|fork|frog|garden|giraffe|grapes|grass|guitar|hamburger|harp|hat|headphones|hedgehog|helicopter|hexagon|horse|hot air balloon|hot dog|house|house plant|ice cream|jacket|kangaroo|key|ladder|lantern|leaf|light bulb|lighthouse|lion|lollipop|mailbox|map|mermaid|monkey|moon|motorbike|mountain|mouse|mug|mushroom|necklace|ocean|octopus|owl|paintbrush|palm tree|panda|pants|parrot|pear|peas|pencil|penguin|piano|pickup truck|pig|pillow|pineapple|pizza|police car|pond|popsicle|potato|rabbit|raccoon|rain|rainbow|rhinoceros|roller coaster|rollerskates|sailboat|sandwich|saxophone|school bus|scissors|sea turtle|see saw|shark|sheep|shoe|skateboard|smiley face|snail|snake|snowflake|snowman|soccer ball|sock|speedboat|spoon|square|squirrel|star|strawberry|submarine|suitcase|sun|swan|sweater|swing set|table|teapot|teddy-bear|telephone|television|tent|tiger|toothbrush|tractor|traffic light|train|tree|triangle|truck|trumpet|t-shirt|umbrella|van|violin|watermelon|whale|windmill|zebra`.split('|');

const slug = (c) => c.replace(/\s+/g, '-');

async function grab(category) {
  const res = await fetch(BASE + encodeURIComponent(category) + '.ndjson', { headers: { Range: `bytes=0-${BYTES}` } });
  if (!res.ok && res.status !== 206) throw new Error(`${category}: HTTP ${res.status}`);
  const lines = (await res.text()).split('\n').slice(0, -1); // last line may be cut off
  const out = [];
  for (const line of lines) {
    const d = JSON.parse(line);
    if (!d.recognized) continue;
    out.push(d.drawing.map(([xs, ys]) => [xs, ys]));
    if (out.length === PER_CATEGORY) break;
  }
  return out;
}

await mkdir('public/quickdraw', { recursive: true });
const done = [];
for (const c of CATEGORIES) {
  try {
    const drawings = await grab(c);
    await writeFile(`public/quickdraw/${slug(c)}.json`, JSON.stringify(drawings));
    done.push(c);
    process.stdout.write('.');
  } catch (e) {
    console.error(`\nskipped ${c}: ${e.message}`);
  }
}
await writeFile('public/quickdraw/index.json', JSON.stringify(done));
console.log(`\n${done.length} categories written to public/quickdraw/`);
