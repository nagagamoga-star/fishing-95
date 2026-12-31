/** What the helper says: a cheerful fishing mate. Every catch line ends with an exclamation mark, because it is good news. */
export const LINES = {
  /* everyday fish: warm and easy */
  catch: ["That's a reel beauty!", "Nice one, mate. Good catch!", "You're really hooked on this!", "Got him! Lovely work!", "Beauty! Well done, you!", "O-fish-ally caught!", "Nice and easy... and in the net!", "You're on a roll... or should I say, on a reel!", "There we go. Another good one!", "No worries at all... you made that look easy!", "Good things come to those who bait!", "Fin-tastic catch!"],
  /* rare and epic: big energy */
  big: ["Wow! What a fish!", "Ripper! Everybody, look at this one!", "Oh my goodness... that is amazing!", "Holy mackerel! What a beauty!", "You little ripper! That's a rare one!", "Whoa! That's o-fish-ally awesome!", "Unbelievable! You're a natural!", "Hook, line and sinker! What a catch!"],
  /* legendary and mythic */
  legend: ["No way! No way! You caught a legend!", "Stop the boat! Look at the size of that!", "Incredible! They'll be telling this story for years!", "That's the catch of a lifetime! Woo hoo!", "You absolute legend! I can't believe it!"],
  best: ["That's your biggest one ever!", "A new personal best! Fantastic!", "You beat your own record! Ripper!", "Bigger than ever! You just keep getting better!"],
  miss: ["Ah, he slipped away. He was just fishing for compliments.", "So close! Have another go.", "Good try, mate. The next one's yours.", "Oh well... there are plenty more fish in the sea.", "Cheeky fish! He'll be back.", "Nearly had him! You're getting better.", "No worries. Even the best anglers miss a few.", "That one got off the hook. Cast again!"],
  /* all start with the word that matters */
  bite: ["Strike!", "Strike! Quick!", "Strike now!", "Strike! He's on!", "Strike! Go, go!"],
  biteRare: ["Strike! Ooh, this one's special!", "Strike! It's a good one!", "Strike! Quick, quick!"],
  hooked: ["Fish on!", "You've got him!", "Hooked him! Nice!", "He's on the line!", "Got a bite, and got him good!"],
  hookedBig: ["Big fish! Hold on!", "Whoa! He's a big one!", "Hang on tight! This one's huge!"],
  fight: ["Steady... steady...", "He's a fighter!", "Ooh, he's got some muscle!", "You're doing great. Keep it smooth.", "He's not coming quietly!", "Nice and calm... you've got this."],
  near: ["Nearly there!", "Almost in the net!", "Here he comes!"],
  wait: ["Steady... steady...", "Here, fishy, fishy, fishy...", "Any second now...", "Patience, mate. They're down there.", "Shh... let him come to you."],
} as const;
/** Jokes that only work for one fish. */
export const PUNS: Record<string, readonly string[]> = {
  'Minnow': ["Small fish, big smile!"], 'Perch': ["That one put you on your perch!"], 'Sooty Grunter': ["He grunted, but you won!"], 'Bream': ["You're bream-ing with talent!", "Dream bream!"], 'Catfish': ["That one's the cat's whiskers!", "Purr-fect catch!"],
  'Barramundi': ["Barra-boom! What a barra!", "That's un-barra-lievable!"], 'Mangrove Jack': ["You hit the jack-pot!"], 'Sand Whiting': ["Worth the whiting for!", "No more whiting around!"], 'Flathead': ["Caught him flat out!", "He fell flat on his face for that one!"], 'Giant Queenfish': ["All hail the queen!", "A royal catch!"],
  'Coral Trout': ["You beauty... no trout about it!", "That one put up a fight, no trout about it!"], 'Red Emperor': ["The emperor has met his match!"], 'Spanish Mackerel': ["Holy mackerel... it IS a mackerel!"], 'Golden Snapper': ["That's a golden moment!", "You struck gold!"], 'Giant Trevally': ["A giant win for you!"], 'Black Marlin': ["Marlin-ificent!"],
};
