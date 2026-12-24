// The story of the Endless Palace: who is in it, what they say and what there is to do. No logic in here.
// A step is { do: kind, ... }; the kinds are in js/palace-steps.js. Lines are [who, words].

export const WHO = {
  orsin: { name: 'Orsin, the Keeper', voice: 0.82, colour: '#c9a2ff' }, isolde: { name: 'Queen Isolde', voice: 1.42, colour: '#ff9d8a' }, bramble: { name: 'Sir Bramble', voice: 0.7, colour: '#c8d2dc' }, grey: { name: 'The Grey King', voice: 0.5, colour: '#8d97a8' }, dragon: { name: '', voice: 1.9, colour: '#9be8a0' }, you: { name: '', voice: 0, colour: '#e8c06a' }, kettle: { name: 'The Kettle', voice: 1.15, colour: '#ffb066' }, portrait: { name: 'A Portrait', voice: 1.05, colour: '#e0c48a' }, box: { name: 'The Music Box', voice: 1.7, colour: '#a8d4ff' },
};
const o = (t) => ['orsin', t], q = (t) => ['isolde', t], b = (t) => ['bramble', t], g = (t) => ['grey', t], k = (t) => ['kettle', t], m = (t) => ['box', t];

/** Each spell is learned by drawing its sign: points across a unit square, y up. */
export const RUNES = {
  light: [[0.5, 0.05], [0.5, 0.95], [0.12, 0.35], [0.88, 0.35], [0.5, 0.95]], lift: [[0.15, 0.2], [0.5, 0.9], [0.85, 0.2], [0.5, 0.45], [0.15, 0.2]], mend: [[0.5, 0.05], [0.12, 0.45], [0.3, 0.88], [0.5, 0.62], [0.7, 0.88], [0.88, 0.45], [0.5, 0.05]],
  fire: [[0.2, 0.1], [0.38, 0.62], [0.52, 0.35], [0.62, 0.95], [0.82, 0.1], [0.2, 0.1]], shield: [[0.5, 0.95], [0.12, 0.78], [0.2, 0.32], [0.5, 0.05], [0.8, 0.32], [0.88, 0.78], [0.5, 0.95]], frost: [[0.5, 0.05], [0.5, 0.95], [0.5, 0.5], [0.1, 0.75], [0.9, 0.25], [0.5, 0.5], [0.9, 0.75], [0.1, 0.25]],
};

/** What the alchemy stand can make. of: what goes in, in any order. line: what it does. how: drink, pour or toss. */
export const POTIONS = {
  broth: { name: "Dragon's Broth", of: ['red', 'gold', 'blue'], colour: [1, 0.5, 0.15], line: 'Wakes anything that sleeps in an egg. Grown dragons love it too.', worth: 40 },
  tonic: { name: 'Heartsease', of: ['red', 'white'], colour: [1, 0.25, 0.4], line: 'Drink it: two more hearts in your next duel.', how: 'drink', worth: 30 },
  ember: { name: 'Firebreath Cordial', of: ['gold', 'red'], colour: [1, 0.42, 0.06], line: 'Drink it: every spell hits much harder for two minutes.', how: 'drink', worth: 30 },
  sight: { name: 'True Sight', of: ['blue', 'white'], colour: [0.45, 0.75, 1], line: 'Drink it: sparks lead you to whatever is hidden.', how: 'drink', worth: 35 },
  grow: { name: 'Growing Draught', of: ['green', 'gold'], colour: [0.45, 1, 0.25], line: 'Let go of it over a pot in the garden: full grown at once.', how: 'pour', worth: 30 },
  mist: { name: 'Sleeping Mist', of: ['violet', 'white'], colour: [0.65, 0.45, 1], line: 'Point at a shade and let go: they all fall asleep.', how: 'toss', worth: 45 },
  fizz: { name: 'Giggle Fizz', of: ['gold', 'violet'], colour: [1, 0.55, 0.9], line: 'Drink it. No reason. It is just very funny.', how: 'drink', worth: 35 },
  solvent: { name: 'Unbinding Solvent', of: ['blue', 'green', 'white'], colour: [0.5, 1, 0.9], line: 'Loosens what should never have been stuck. Paint, for example.', how: 'pour', worth: 55 },
  hue: { name: 'Chameleon Elixir', of: ['violet', 'green', 'red'], colour: [0.6, 0.9, 0.5], line: 'Give it to a dragon and pick a new colour.', how: 'pour', worth: 60 },
};
const sorted = (a) => [...a].sort().join();
export const potionOf = (mix) => Object.keys(POTIONS).find((k) => sorted(POTIONS[k].of) === sorted(mix)) || null;
/** The recipe a failed mixture came closest to, and how many things in it were right. */
export const nearestTo = (mix) => { let best = { k: null, right: 0 }; for (const [k, P] of Object.entries(POTIONS)) { const left = [...P.of]; let right = 0; for (const m of mix) { const i = left.indexOf(m); if (i >= 0) { left.splice(i, 1); right++; } } if (right > best.right) best = { k, right }; } return best; };
/** What grows or lies about in which hall. */
export const GROWS = { throne: ['gold', 'red'], library: ['blue', 'white'], garden: ['green', 'red', 'gold'], kitchen: ['red', 'gold'], observatory: ['blue', 'white'], armoury: ['violet', 'red'], ballroom: ['violet', 'gold'], treasury: ['white', 'violet'], gallery: ['green', 'blue'] };

export const STORY = [
  { name: 'The Grey', hall: 'throne', steps: [
    { do: 'wand', text: 'There is a wand on the cushion. Hold the trigger next to it, or point at it from here.' },
    { do: 'aim', what: 'statue', n: 1, text: 'Someone is standing here, grey as stone. Point the wand at them and hold the trigger.' },
    { do: 'talk', who: 'orsin', lines: [o('Ah! Warmth! I have had an itchy nose for a hundred years.'), o('I am Orsin, Keeper of the Endless Palace. A greyness came. It took the colours, then the music, and then it took us.'), o('That wand has not worked for anyone since the Queen vanished. And it works for you.'), o('Let me teach you the first sign. Follow the lights with the tip of your wand.')] },
    { do: 'rune', spell: 'light' },
    { do: 'aim', what: 'candle', n: 6, text: 'Light the six candles. Point at each one and hold the trigger.' },
    { do: 'wake', hall: 'throne', all: true },
    { do: 'talk', who: 'orsin', lines: [o('Red silk! Gold! And look, it is running out of the door! Every hall has its colours back!'), o('But colour is not life. The kitchen will not cook, the garden will not grow, and the stars will not turn.'), o('Every hall has a heartstone, and somebody took them out of their stands. I hid one. It was under my hat.'), o('Take it. Set it in the golden claw.')] },
    { do: 'heart', hall: 'throne', text: "Pick up the heartstone and set it in the golden claw." },
    { do: 'talk', who: 'orsin', lines: [o('There! One heart beating. Eight halls to go, and at the end of them, I hope, our Queen.'), o('One thing about this palace: when you are not watching a room, it moves. Follow the golden sparks.'), o('Take my old satchel, too. It hangs at your hip. Whatever grows or glitters goes in there. You will need it.'), o('And please walk slowly. Everyone who ever ran in this palace broke a vase.')], reward: { gold: 20 } }] },

  { name: 'The Runaway Books', hall: 'library', steps: [
    { do: 'go', hall: 'library' }, { do: 'talk', who: 'orsin', lines: [o('The Great Library. Forty thousand books, and every one of them is in a mood.'), o('Without its heart, the catalogue has come apart. The three great volumes flew off, and the desk will not open without them.'), o('You will need the sign for Lift.')] }, { do: 'rune', spell: 'lift' },
    { do: 'aim', what: 'book', n: 4, text: 'Catch the four runaway books. Keep pointing until they give up.' },
    { do: 'order', set: 'books', text: 'Lay the three great books on the desk in the order of the verse.' },
    { do: 'fetch', what: 'letter', where: 'desk', text: 'The desk clicked open. There is a letter inside. Pick it up.' },
    { do: 'read', title: 'A letter, unsent', text: 'My dear Isolde,\nyou say a palace must grow and change. I say it was perfect the day we finished it. I will find a way to keep it exactly as it is.\nForever, your brother,\nAldric' },
    { do: 'heart', hall: 'library', text: 'The letter was hiding a heartstone. Set it in the claw.' }, { do: 'talk', who: 'orsin', lines: [o('Prince Aldric... He helped to build this place, brick by brick. He vanished on the same day as the Queen.'), o('So it was no thief who took the hearts. It was somebody who loved this palace too much.')], reward: { gold: 30 } }] },

  { name: 'The Sleeping Garden', hall: 'garden', steps: [
    { do: 'go', hall: 'garden' }, { do: 'talk', who: 'orsin', lines: [o('The Winter Garden. It is always summer in here, whatever the weather outside. But nothing has grown for a hundred years.'), o('Plants do not need commands. They need the sign for Mend, and a little patience.')] }, { do: 'rune', spell: 'mend' },
    { do: 'aim', what: 'plant', n: 5, text: 'Mend the five withered plants.' },
    { do: 'gather', new: true, need: { green: 2, red: 1 }, text: 'They are bearing again! Pick two Moss dew and a Dragonfruit. Let go, and they go into your satchel.' },
    { do: 'seek', what: 'egg', n: 1, text: 'Something in here is warm and alive. Sweep the wand around: it ticks faster as you point closer.' },
    { do: 'heart', hall: 'garden', text: 'The egg was keeping a heartstone warm. Set it in the claw.' },
    { do: 'talk', who: 'orsin', lines: [o('That is a dragon egg. The last dragon flew away before I had grey hair.'), o('It is far too cold. Only a hot broth can wake it, and only the Kettle knows the recipe. To the kitchen!'), o('And the potting bench works again. Put one of anything in a pot, and it becomes three.')], reward: { gold: 30 } }] },

  { name: 'Something in the Kettle', hall: 'kitchen', steps: [
    { do: 'go', hall: 'kitchen' }, { do: 'talk', who: 'kettle', lines: [k('At last, a customer! I am the Kettle. Yes, I talk. You talk too, and nobody makes a fuss about it.'), k('A cold egg? Then you need a hot stove. I will show you the sign for Fire. Mind your eyebrows.')] }, { do: 'rune', spell: 'fire' },
    { do: 'aim', what: 'burner', n: 3, text: 'Light the three kitchen lamps with Fire.' },
    { do: 'make', what: 'broth', text: "Brew Dragon's Broth at the alchemy stand. Drop in Dragonfruit, Honey light and Bottled sky, then stir." },
    { do: 'use', what: 'broth', on: 'egg', text: 'Take the flask and pour it over the egg.' },
    { do: 'hatch' }, { do: 'choose', set: 'colour' }, { do: 'choose', set: 'name' }, { do: 'heart', hall: 'kitchen', text: 'It was sitting on a heartstone the whole time. Set it in the claw.' },
    { do: 'talk', who: 'kettle', lines: [k('It likes you! It has already decided that you are its mother. Congratulations.'), k('Dragons grow on candied plums. When you find one, hold it out. It will come and take it from your hand.'), k('And the alchemy stand is yours now. Mix two things, mix three, see what happens. People will ask you for potions. They pay, too.')], reward: { gold: 40, plums: 1 } }] },

  { name: 'The Broken Sky', hall: 'observatory', steps: [
    { do: 'go', hall: 'observatory' }, { do: 'talk', who: 'orsin', lines: [o('Careful where you point that. Without its heart, the sky lost its grip, and the stars fell in.'), o('They are shy. Catch them, and then we will hang them where they belong.')] },
    { do: 'aim', what: 'star', n: 6, text: 'Catch the six fallen stars. They dart away, so follow them with the wand.' },
    { do: 'stars', which: 'crown', text: 'Join the stars. Hold the trigger on the bright one and draw to the next.' }, { do: 'stars', which: 'swan', text: 'The Swan. Watch how it goes, then draw it.' }, { do: 'stars', which: 'dragon', text: 'And the Dragon. Yours is watching very closely.' },
    { do: 'read', title: 'Scratched into the telescope', text: 'I asked the sky to stop turning, and it did.\nThe spell works. A little grey at the edges, but it works.\nIsolde came to talk me out of it. I asked her to wait in the gallery, inside a picture, where nothing can ever hurt her.\nA.' },
    { do: 'heart', hall: 'observatory', text: 'The last star was no star at all. Set the heartstone in the claw.' },
    { do: 'talk', who: 'orsin', lines: [o('So it was Aldric. He did not want to steal anything. He wanted to keep it, and squeezed too hard.'), o('And the Queen is in a painting. We have rather a lot of paintings.'), o('His shades will not like this. Before we look for her, you had better learn to defend yourself.')], reward: { gold: 40, plums: 1 } }] },

  { name: 'A Knight, Mostly', hall: 'armoury', steps: [
    { do: 'go', hall: 'armoury' }, { do: 'talk', who: 'bramble', lines: [b('HALT! Who goes there? Oh. A guest. Forgive me, I am out of practice, and out of body.'), b('Sir Bramble. I left my armour one winter, and only the shield still answers. It is me. I am the shield.'), b('Here is the sign that kept three kings alive. The fourth one ducked.')] }, { do: 'rune', spell: 'shield' },
    { do: 'block', n: 4, text: 'Hold the grip to raise your shield. Stop four practice bolts. Stay where you are: a shield beats running.' },
    { do: 'fit', gem: 'ruby', text: 'A ruby for your wand. Pick it up and touch it to the tip.' },
    { do: 'duel', waves: [[{ kind: 'plain' }], [{ kind: 'plain' }, { kind: 'plain' }]], text: 'Shades! Hold the trigger on them. Hold the grip when their eyes glow. Do not walk into walls to dodge.' },
    { do: 'heart', hall: 'armoury', text: 'They were guarding a heartstone. Set it in the claw.' }, { do: 'talk', who: 'bramble', lines: [b('Splendid! You fight like a windmill, but a windmill that wins.'), b('They were people once, you know. Courtiers, cooks, gardeners. When you defeat one, it goes home.'), b('If they are too many for you, brew something. Moon sugar and Plum thunder puts anybody to sleep.')], reward: { gold: 50, plums: 1 }, learn: 'mist' }] },

  { name: 'The Last Dance', hall: 'ballroom', steps: [
    { do: 'go', hall: 'ballroom' }, { do: 'talk', who: 'box', lines: [m('Pl... ink. Hel... lo. I am... the Music... Box. I have... run down.'), m('My key... is some... where...')] },
    { do: 'fetch', what: 'key', text: 'Find the little golden key and pick it up.' }, { do: 'give', what: 'key', who: 'box', text: 'Wind up the Music Box: let go of the key at the lock.' },
    { do: 'talk', who: 'box', lines: [m('Oh! Oh, that is better! Plink! I have not felt this wound up in a hundred years.'), m('But I have forgotten the song. If I hum it, can you ring it back to me?')] },
    { do: 'melody', rounds: 3, start: 3, text: 'Listen, then ring the same crystals in the same order.' }, { do: 'path', n: 8, dance: true, text: 'Now the dance! Step onto each light as it appears, one, two, three. Walking pace.' },
    { do: 'duel', waves: [[{ kind: 'plain' }, { kind: 'pale' }], [{ kind: 'pale' }, { kind: 'pale' }]], text: 'Uninvited guests. Pale shades shrug off Light: press A until your wand burns with Fire.' },
    { do: 'heart', hall: 'ballroom', text: 'One of them dropped a heartstone. Set it in the claw.' }, { do: 'talk', who: 'box', lines: [m('That was it! That was the whole song! The Queen used to dance to it with her brother.'), m('He always led. He never once let her lead. Plink.')], reward: { gold: 50, plums: 1 } }] },

  { name: "The Dragon's Hoard", hall: 'treasury', steps: [
    { do: 'go', hall: 'treasury' }, { do: 'talk', who: 'orsin', lines: [o('The Treasury. The old dragon slept here, and she trusted nobody. Three locks, one after the other.'), o('First the light. Turn the mirrors so the beam reaches the heart stone.')] },
    { do: 'mirrors', n: 3, text: 'Point at a mirror and hold the trigger to turn it. Lead the light to the red heart stone.' },
    { do: 'weigh', left: 7, weights: [1, 2, 4, 5], text: 'Second, the scales. Put the golden lion in one pan and find out exactly how heavy it is.' },
    { do: 'riddle', which: 'hoard' }, { do: 'fetch', what: 'key', text: 'The lock coughs up a key. Take it.' }, { do: 'chest', loot: 'crown', part: 1, text: 'Put the key in the lock of the chest.' },
    { do: 'heart', hall: 'treasury', text: 'And under the crown, a heartstone. Set it in the claw.' },
    { do: 'talk', who: 'orsin', lines: [o('A third of the Crown of Hours. While it was whole, time in the palace ran as it should.'), o('Aldric broke it. That is how he stopped the clocks.'), o('And look at your dragon! It has slept on gold for five minutes and it has doubled in size.')], reward: { gold: 80, grow: 1 } }] },

  { name: 'The Queen in the Picture', hall: 'gallery', steps: [
    { do: 'go', hall: 'gallery' }, { do: 'talk', who: 'orsin', lines: [o('Somewhere in the Long Gallery, a hundred years of dust, and one Queen.'), o('Brush the paintings clean. Gently! They are older than I am.')] },
    { do: 'paint', art: ['lilies'], text: 'Hold the trigger and brush the wand over the painting until it is clean.' }, { do: 'paint', art: ['pitcher'], queen: true, text: 'This one is breathing. Clean it.' },
    { do: 'talk', who: 'orsin', lines: [o('It is her! She can see us. But she is stuck fast in the paint.'), o('Unbinding Solvent. Bottled sky, Moss dew and Moon sugar. If you have all three, the kitchen can do the rest.')], learn: 'solvent' },
    { do: 'gather', need: { blue: 1, green: 1, white: 1 }, text: 'You need Bottled sky, Moss dew and Moon sugar in your satchel. Take what is missing.' },
    { do: 'go', hall: 'kitchen' }, { do: 'make', what: 'solvent', text: 'Brew the Unbinding Solvent: Bottled sky, Moss dew and Moon sugar. Then stir.' }, { do: 'go', hall: 'gallery' },
    { do: 'use', what: 'solvent', on: 'queen', text: 'Take the solvent and pour it on the painting. Reach into the satchel at your hip if you put it away.' },
    { do: 'talk', who: 'isolde', arrive: true, lines: [q('...and another thing, Aldric, you cannot keep a... Oh. You are not Aldric.'), q('A hundred years? I have been standing in that kitchen for a hundred years, holding a jug?'), q('Thank you, my friend. I am Isolde. My brother is not cruel. He is frightened, and he is very good at magic.'), q('Those were his ember shades you felt in the walls. Fire only feeds them. You will need Frost.')] },
    { do: 'rune', spell: 'frost' }, { do: 'duel', waves: [[{ kind: 'ember' }, { kind: 'plain' }], [{ kind: 'ember' }, { kind: 'pale' }], [{ kind: 'ember' }, { kind: 'pale' }, { kind: 'plain' }]], text: 'Red eyes: Frost. Blue eyes: Fire. White eyes: anything. Press A to change spell.' },
    { do: 'crown', part: 2, text: 'They were guarding a second piece of the crown. Take it.' }, { do: 'heart', hall: 'gallery', text: 'And the last heartstone but one. Set it in the claw.' }, { do: 'talk', who: 'isolde', lines: [q('Two pieces. Aldric will be holding the third. He always was a poor sharer.'), q('He has gone to the Throne Hall. He has been waiting for someone brave enough to argue with him.'), q('Rest first, if you like. Brew something strong. Then come. I will be right behind you.')], reward: { gold: 80, plums: 2 } }] },

  { name: 'The Grey King', hall: 'throne', steps: [
    { do: 'grey', hall: 'throne' }, { do: 'go', hall: 'throne' }, { do: 'talk', who: 'grey', boss: true, lines: [g('You woke them. Every hall. I had them perfect, and you woke them.'), g('Do you know what happens to things that change? They end.'), q('Aldric. Everything ends. That is why we dance while it is playing.'), g('No. Not this. Not my palace. Not ever.')] },
    { do: 'duel', boss: 1, waves: [[{ kind: 'king', hp: 9 }]], text: 'Block his bolts, and strike between them.' }, { do: 'duel', boss: 2, waves: [[{ kind: 'king', hp: 11, shift: true }, { kind: 'plain' }]], text: 'His eyes change colour. Change your spell with A.' },
    { do: 'aim', what: 'candle', n: 5, boss: true, text: 'The hall is going dark! Light the candles again.' }, { do: 'duel', boss: 3, waves: [[{ kind: 'king', hp: 13, shift: true }, { kind: 'pale' }, { kind: 'ember' }]], text: 'He is tiring. So is the Grey. One more time!' },
    { do: 'clash', text: 'Beam against beam! Hold the trigger on him and do not let go.' }, { do: 'talk', who: 'grey', boss: true, freed: true, lines: [g('I can hear it. The song. I had forgotten that it has an ending.'), g('...It is a good ending.'), q('Come home, little brother. The kettle is on. The kettle has opinions about you.')] },
    { do: 'crown', part: 3, text: 'He holds out the last piece of the crown. Take it.' }, { do: 'give', what: 'crown', who: 'isolde', text: 'The Crown of Hours is whole. Give it to the Queen.' }, { do: 'wake', hall: 'throne', grand: true }, { do: 'talk', who: 'isolde', crowned: true, lines: [q('The Crown of Hours is whole. Listen. The clocks!'), q('This palace grows a new room every time somebody finds something new to do in it.'), q('So it will never be finished. Isn\'t that wonderful?'), o('There are still lost things to find, letters to answer, and I never did get my watch back.'), q('Stay as long as you like. You are the Keeper\'s Keeper now.')], reward: { gold: 200, grow: 1 } }] },
];

/** Constellations: stars across a unit square, and the order to join them in. */
export const FIGURES = {
  crown: { name: 'The Crown', at: [[0.05, 0.2], [0.12, 0.8], [0.32, 0.42], [0.5, 0.92], [0.68, 0.42], [0.88, 0.8], [0.95, 0.2]], path: [0, 1, 2, 3, 4, 5, 6, 0] }, swan: { name: 'The Swan', at: [[0.1, 0.5], [0.35, 0.5], [0.62, 0.52], [0.95, 0.62], [0.45, 0.95], [0.5, 0.05]], path: [0, 1, 4, 2, 5, 1, 2, 3] },
  dragon: { name: 'The Dragon', at: [[0.05, 0.1], [0.25, 0.32], [0.12, 0.6], [0.4, 0.72], [0.58, 0.45], [0.8, 0.55], [0.95, 0.85], [0.72, 0.95]], path: [0, 1, 2, 3, 4, 5, 6, 7, 5] }, kettle: { name: 'The Kettle', at: [[0.25, 0.1], [0.75, 0.1], [0.85, 0.5], [0.65, 0.75], [0.35, 0.75], [0.15, 0.5], [0.0, 0.85]], path: [0, 1, 2, 3, 4, 5, 0], extra: [5, 6] },
  key: { name: 'The Key', at: [[0.05, 0.5], [0.2, 0.72], [0.38, 0.5], [0.2, 0.28], [0.8, 0.5], [0.8, 0.25], [0.97, 0.5]], path: [2, 1, 0, 3, 2, 4, 5] }, hare: { name: 'The Hare', at: [[0.15, 0.1], [0.3, 0.45], [0.55, 0.5], [0.68, 0.3], [0.75, 0.68], [0.6, 0.98], [0.9, 0.95]], path: [0, 1, 2, 3, 2, 4, 5, 4, 6] }, ship: { name: 'The Ship', at: [[0.05, 0.3], [0.25, 0.05], [0.75, 0.05], [0.95, 0.35], [0.5, 0.3], [0.5, 0.95], [0.82, 0.45]], path: [0, 1, 2, 3, 0, 4, 5, 6, 4] },
};

export const RIDDLES = {
  hoard: { ask: 'The lock whispers: "The more you take, the more you leave behind." What am I?', options: ['Footsteps', 'Gold', 'Dragons'], right: 0, who: 'the lock' },
  list: [
    { ask: 'I have cities but no houses, rivers but no water, and forests but no trees.', options: ['A dream', 'A map', 'A painting'], right: 1 }, { ask: 'I speak without a mouth and hear without ears. I only live in big rooms.', options: ['An echo', 'A ghost', 'A draught'], right: 0 },
    { ask: 'I have hands but cannot clap, and a face but cannot smile.', options: ['A statue', 'A glove', 'A clock'], right: 2 }, { ask: 'The more there is of me, the less you see.', options: ['Fog', 'Darkness', 'Dust'], right: 1 },
    { ask: 'I am full of holes, yet I hold water.', options: ['A sponge', 'A net', 'A roof'], right: 0 }, { ask: 'Break me before you can use me.', options: ['A promise', 'An egg', 'A lock'], right: 1 },
    { ask: 'I go up when the rain comes down.', options: ['A river', 'A kite', 'An umbrella'], right: 2 }, { ask: 'I get wetter the more I dry.', options: ['A towel', 'A sponge', 'The sun'], right: 0 },
    { ask: 'I have a neck but no head, and I wear a cap.', options: ['A king', 'A bottle', 'A mushroom'], right: 1 }, { ask: 'You can catch me but never throw me.', options: ['A cold', 'A ball', 'A fish'], right: 0 },
    { ask: 'I have one eye and cannot see.', options: ['A pirate', 'A storm', 'A needle'], right: 2 }, { ask: 'What belongs to you, but others use it more?', options: ['Your name', 'Your chair', 'Your gold'], right: 0 },
  ],
};

/** Letters that turn up in the halls. `after`: chapters finished. */
export const SIDE = [
  { id: 'watch', after: 1, hall: 'throne', name: "The Keeper's Watch", from: 'Orsin', text: 'I have mislaid my pocket watch. It is somewhere in the palace, which narrows it down very little. It ticks. So do you, with that wand.', steps: [{ do: 'seek', what: 'watch', n: 1, text: "Find Orsin's watch. The wand ticks faster as you point closer." }, { do: 'give', what: 'watch', who: 'orsin', text: 'Bring the watch to Orsin and put it in his hand.' }], end: 'Orsin: "It is four minutes slow. So am I. Thank you."', gold: 40 },
  { id: 'overdue', after: 2, hall: 'library', name: 'Overdue', from: 'The Head Librarian', text: 'Eight books are ninety-nine years overdue. They are now flying around and biting people. Kindly return them.', steps: [{ do: 'aim', what: 'book', n: 8, wild: 1.6, text: 'Catch the eight overdue books. These ones are quick.' }], end: 'The Librarian has cancelled your fine of 36,000 gold.', gold: 45 },
  { id: 'riddler', after: 2, hall: 'gallery', name: 'The Riddling Portrait', from: 'A Portrait', text: 'I am bored. I have been looking at the same wall since 1741. Answer three riddles and I will tell everybody that you are clever.', steps: [{ do: 'riddle', n: 3 }], end: 'The Portrait tells everybody that you are clever.', gold: 45 },
  { id: 'butterflies', after: 3, hall: 'garden', name: 'Butterfly Census', from: 'The Head Gardener', text: 'It is the annual counting of the butterflies. Please touch each one softly with your light, so that nobody is counted twice.', steps: [{ do: 'aim', what: 'butterfly', n: 8, text: 'Count the eight butterflies: point at each one until it glows.' }], end: 'Final count: eight. Last year it was also eight. The Gardener is thrilled.', gold: 45 },
  { id: 'cake', after: 4, hall: 'kitchen', name: 'The Birthday Cake', from: 'The Kettle', text: 'It is the dragon\'s birthday. It is one week old. We are making a cake with five ingredients, and nobody is to tell the smoke alarm.', steps: [{ do: 'brew', recipe: ['gold', 'white', 'red', 'green', 'gold'], name: 'Birthday Cake', text: 'Bake the cake: five ingredients, in the right order.' }, { do: 'give', what: 'cake', who: 'dragon', text: 'Hold the cake out to the dragon. Mind your fingers.' }], end: 'The cake lasted four seconds. Your dragon is asleep on its back.', gold: 50, plums: 1 },
  { id: 'clocks', after: 5, hall: 'any', name: 'Stopped Clocks', from: 'The Clockmaker', text: 'Every clock in the palace stopped at the same minute. I cannot fix them from in here. I am in the cuckoo clock.', steps: [{ do: 'aim', what: 'clock', n: 5, text: 'Mend the five stopped clocks.' }, { do: 'go', hall: 'any' }, { do: 'aim', what: 'clock', n: 4, text: 'Four more are hiding in here.' }], end: 'Cuckoo! That means thank you.', gold: 55 },
  { id: 'sky', after: 5, hall: 'observatory', name: 'The Unfinished Sky', from: 'The Astronomer', text: 'Three constellations were never hung, because of a disagreement about the Hare. I have won the disagreement. There is a Hare.', steps: [{ do: 'stars', which: 'key', text: 'Hang the Key.' }, { do: 'stars', which: 'hare', text: 'Hang the Hare.' }, { do: 'stars', which: 'ship', text: 'Hang the Ship.' }], end: 'The Hare is the best one. Everybody says so.', gold: 60 },
  { id: 'ladder', after: 6, hall: 'armoury', name: "Bramble's Challenge", from: 'Sir Bramble', text: 'Three rounds, no mercy, tea afterwards. I hold the record. I am a shield, so nobody checks.', steps: [{ do: 'duel', waves: [[{ kind: 'plain' }, { kind: 'plain' }], [{ kind: 'pale' }, { kind: 'plain' }, { kind: 'pale' }], [{ kind: 'pale' }, { kind: 'pale' }, { kind: 'plain' }]], text: 'Three rounds. Shield up when their eyes glow.' }], end: 'Sir Bramble demands a rematch, and also tea.', gold: 70 },
  { id: 'nightcap', after: 6, hall: 'kitchen', name: 'A Knight Cap', from: 'Sir Bramble', text: 'I have not slept since I became a shield. Shields do not have eyelids. Is there something in that kitchen of yours that could help?', steps: [{ do: 'make', what: 'mist', text: 'Brew Sleeping Mist: Plum thunder and Moon sugar, then stir.' }, { do: 'give', what: 'mist', who: 'bramble', text: 'Give the Sleeping Mist to Sir Bramble.' }], end: 'Sir Bramble is asleep. He snores like a gong.', gold: 65 },
  { id: 'orchard', after: 3, hall: 'garden', name: 'A Very Small Orchard', from: 'The Head Gardener', text: 'One of my seedlings has gone lonely. Plant it a friend at the potting bench, help it along, and pick what it gives you.', steps: [{ do: 'plant', text: 'Put something from your satchel into a pot, mend it until it is grown, and pick the fruit.' }], end: 'The Gardener has named the plants after you. All of them.', gold: 45 },
  { id: 'chest', after: 5, hall: 'any', name: 'The Chest Without a Key', from: 'Anonymous', text: 'I locked my best things in a chest and hid the key from myself. I was very good at it. Whatever is inside is yours if you find it.', steps: [{ do: 'seek', what: 'key', n: 1, text: 'Sweep the wand around until it ticks fast. The key is in here somewhere.' }, { do: 'chest', loot: 'treasure', text: 'Put the key in the lock.' }], end: 'It was mostly socks, once.', gold: 30 },
  { id: 'weights', after: 8, hall: 'treasury', name: 'Worth Its Weight', from: 'The Lock', text: 'My cousin the Scales is feeling unbalanced. The golden lion has been eating again. How heavy is it now?', steps: [{ do: 'weigh', left: 11, weights: [1, 3, 4, 8], text: 'Balance the scales exactly.' }, { do: 'weigh', left: 6, weights: [2, 3, 7, 1], text: 'It has been on a diet. Weigh it again.' }], end: 'Perfectly balanced. The Lock is moved. Only a little, it is a lock.', gold: 70 },
  { id: 'encore', after: 7, hall: 'ballroom', name: 'Encore', from: 'The Music Box', text: 'I remembered the second half! It is longer. It is much longer. Plink.', steps: [{ do: 'melody', rounds: 4, start: 5, text: 'The long song. Listen first.' }], end: 'A standing ovation from forty empty chairs.', gold: 65 },
  { id: 'locks', after: 8, hall: 'treasury', name: 'Light in the Dark', from: 'The Lock', text: 'You opened me. Nobody opens me. I have three cousins who would like a word.', steps: [{ do: 'mirrors', n: 4, text: 'The first cousin.' }, { do: 'mirrors', n: 5, text: 'The second cousin.' }, { do: 'mirrors', n: 5, text: 'The third cousin, who is difficult.' }], end: 'The locks are planning a family reunion.', gold: 75 },
  { id: 'restorer', after: 9, hall: 'gallery', name: 'The Restorer', from: 'Queen Isolde', text: 'I promised the others that I would send somebody. It is dusty in there. Three frames, whenever you have a moment.', steps: [{ do: 'paint', art: ['wave', 'bedroom', 'paris'], text: 'Clean the three paintings.' }], end: 'Somewhere in the wave, a tiny fisherman waves back.', gold: 80 },
  { id: 'cat', after: 9, hall: 'any', name: 'The Stone Cat', from: 'Anonymous', text: 'There is a stone cat. It moves when you are not looking. I have told people about it. Nobody believes me. Please find it four times.', steps: [{ do: 'cat', n: 4, text: 'Find the stone cat. Look away, and it will be somewhere else.' }], end: 'The cat has decided to live with you. It has not told you yet.', gold: 90 },
];

/** Little jobs that never run out. */
export const ERRANDS = [
  { hall: 'any', name: 'Lamplighter', step: { do: 'aim', what: 'candle', n: 7, text: 'Light seven candles.' } }, { hall: 'library', name: 'Loose pages', step: { do: 'aim', what: 'book', n: 6, wild: 1.4, text: 'Six books are loose again.' } }, { hall: 'garden', name: 'Watering day', step: { do: 'aim', what: 'plant', n: 6, text: 'Six thirsty plants.' } }, { hall: 'observatory', name: 'Star shower', step: { do: 'aim', what: 'star', n: 9, text: 'Nine stars came loose in the night.' } },
  { hall: 'ballroom', name: 'Request night', step: { do: 'melody', rounds: 3, start: 4, text: 'Somebody asked for a song.' } }, { hall: 'treasury', name: 'Lost key', step: { do: 'mirrors', n: 4, text: 'Open the chest with light.' } }, { hall: 'kitchen', name: 'Lunch rush', step: { do: 'brew', random: 4, name: 'Soup of the Day', text: 'Soup of the Day. Follow the recipe.' } }, { hall: 'armoury', name: 'Night watch', step: { do: 'duel', random: true, text: 'A few stray shades.' } },
  { hall: 'gallery', name: 'Dusting', step: { do: 'paint', random: 1, text: 'One painting needs a dusting.' } }, { hall: 'ballroom', name: 'Dance lesson', step: { do: 'path', n: 10, dance: true, text: 'Ten steps, in time.' } }, { hall: 'any', name: 'Lost and found', step: { do: 'seek', what: 'watch', n: 2, text: 'Two lost things are hidden in here.' } }, { hall: 'gallery', name: 'A bored portrait', step: { do: 'riddle', n: 2 } }, { hall: 'garden', name: 'Butterfly recount', step: { do: 'aim', what: 'butterfly', n: 7, text: 'Count seven butterflies.' } },
];

/** Who asks for potions at the silver tray, and what they say when they get one. */
export const ASKERS = [['The Cook', 'The Cook: "Finally. Dinner can explode again."'], ['The Astronomer', 'The Astronomer: "I can see my house from here. It is this one."'], ['The Head Librarian', 'The Librarian stamps your hand. It says THANK YOU, quietly.'], ['The Clockmaker', 'The Clockmaker: "Cuckoo!"'], ['Sir Bramble', 'Sir Bramble: "For medicinal purposes, naturally."'], ['The Head Gardener', 'The Gardener waters the thank-you card. It grows.'], ['A Portrait', 'The Portrait winks. Paint falls off.'], ['Lady Marrow', 'Lady Marrow, first floor, haunted: "Delightful. I felt that."']];

export const NAMES = ['Pumpkin', 'Cinder', 'Pickle', 'Sir Toasty', 'Nimbus', 'Mango', 'Waffles', 'Duchess'];
export const SHOP = [
  { id: 'treat', name: 'Candied plum', cost: 25, line: 'Your dragon grows a little.', many: true }, { id: 'crate', name: 'Mystery crate', cost: 30, line: 'Four surprise ingredients.', many: true }, { id: 'heart', name: 'Heart charm', cost: 90, line: 'One more heart in duels.', max: 3 }, { id: 'power', name: 'Wand crystal', cost: 120, line: 'Every spell works faster.', max: 3 }, { id: 'ward', name: 'Silver shield', cost: 100, line: 'Your shield lasts longer.', max: 2 },
  { id: 'feather', name: 'Feather compass', cost: 80, line: 'Golden feathers turn up more often.', max: 1 }, { id: 'crownhat', name: 'Tiny dragon crown', cost: 150, line: 'For your dragon. Purely cosmetic. Essential.', max: 1 }, { id: 'rainbow', name: 'Rainbow core', cost: 200, line: 'Your wand sparkles in every colour.', max: 1 },
];
export const FEATHERS = 20;

/** Who reads a letter out. Everybody writes their own, except those nobody ever meets. */
export const WRITERS = { Orsin: 'orsin', 'The Head Librarian': 'librarian', 'A Portrait': 'portrait', 'The Head Gardener': 'gardener', 'The Kettle': 'kettle', 'The Clockmaker': 'clockmaker', 'The Astronomer': 'astronomer', 'Sir Bramble': 'bramble', 'The Music Box': 'box', 'The Lock': 'lock', 'Queen Isolde': 'isolde', Anonymous: 'anonymous' };

/** Everything that is said out loud, as [voice, words]. tools/bake_voices.py makes a recording of each. */
export function script() {
  const out = []; let free = false;
  for (const { steps } of STORY) for (const s of steps) { if (s.freed) free = true; for (const [w, t] of s.lines || []) out.push([w === 'grey' && free ? 'aldric' : w, t]); if (s.do === 'read') out.push(['aldric', s.text]); if (s.which && RIDDLES[s.which]) out.push(['lock', RIDDLES[s.which].ask]); }
  for (const s of SIDE) out.push([WRITERS[s.from], s.text]); for (const r of RIDDLES.list) out.push(['portrait', r.ask]);
  return out;
}
