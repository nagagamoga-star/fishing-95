/** What the helper says: a big-game sports announcer who is really on your side. Three dots are a dramatic pause; capitals are for the caption. */
export const LINES = {
  /* everyday fish: a friendly announcer */
  catch: ["And he's hooked a beauty! A reel classic!", "It's in the net... and that is how it's done!", "And the catch of the day goes to... YOU!", "Smooth cast. Clean strike. What a play!", "That catch was fin-tastic... the judges are impressed!", "He shoots... he scores... he FISHES!", "Textbook fishing, folks! Absolutely o-fish-al!", "Down goes the float... up goes the crowd!", "Good things come to those... who bait!", "And that one's in the books! Lovely work!", "Another one on the board! You're on a roll... or is it a reel?!", "The rod... the reel... the REAL deal!"],
  /* rare and epic: stadium roar */
  big: ["UNBELIEVABLE! That is a trophy fish, ladies and gentlemen!", "Oh, what a catch! The stadium is ROARING!", "Hook... line... and SINKER! What a moment!", "Stop the clock! That... is a rare one!", "Holy mackerel! They are dancing in the stands!", "From out of the deep... comes a CHAMPION!", "You don't see that every day, folks... what a RIPPER!", "He went for the big one... and he GOT it!"],
  /* epic and legendary: grand final */
  legend: ["This is it... the final seconds... HE'S DONE IT! He has landed a legend!", "Ladies and gentlemen... you are watching HISTORY!", "They said it couldn't be done... they were WRONG!", "The siren sounds... the crowd erupts... GRAND FINAL glory!", "In all my years calling fish... I have never... seen ANYTHING like it!"],
  /* mythic: hushed awe, then the roof comes off */
  awe: ["Shh... nobody move... it can't be... IT IS! The biggest fish of them all!", "Quiet, please... something is rising... something huge... OH MY GOODNESS! WHAT A MONSTER!", "I can hardly say it... folks... the legend... is REAL! Unbelievable scenes!"],
  best: ["A NEW PERSONAL BEST! The crowd goes wild!", "The old record... is GONE! Your biggest one ever!", "Bigger... better... it's a NEW RECORD!", "Tear up the record books... that's your best yet!"],
  fresh: ["A species never seen before in these waters... history is made!", "Hold the phone... that's a BRAND NEW fish for the collection!", "Ladies and gentlemen... please welcome... a new species!", "A first! A debut! Give it up for the new fish in town!"],
  miss: ["Ohhh, so close! That one lives to swim another day.", "He slips away... but what a contest!", "Denied... at the last second! Shake it off, champ.", "The fish takes that round. You'll get the next one.", "Ohhh... he was just fishing for compliments.", "Not this time, folks... but this angler never gives up!", "So close... you could almost smell it! Go again.", "Plenty more fish in the sea... and plenty more time on the clock."],
  /* a nibble gives time for a build-up */
  nibble: ["Something's on the line... get ready!", "The rod bends... this could be BIG!", "Hold it... hold it... wait for the run!", "A nibble... the crowd goes quiet...", "Here it comes... don't blink!"],
  /* the fish is on NOW: the word that matters always comes first */
  bite: ["STRIKE!", "STRIKE! Go, go, go!", "STRIKE! He's on!", "STRIKE! Now, now!", "STRIKE! Hit it!"],
  biteRare: ["STRIKE! This could be BIG!", "STRIKE! It's a trophy!", "STRIKE! Hit it, champ!"],
  hooked: ["He's hooked up! Game on!", "Fish ON! Here we go!", "And we are under way!", "Got him! The battle begins!", "Hook set... and it's ON!"],
  hookedBig: ["Oh, that's a BIG one! Hold on tight!", "Look at that rod bend! It's a giant!", "Heavyweight on the line! Hang on!"],
  fight: ["Steady... steady...", "He's a fighter, folks!", "The crowd is on its feet!", "What a contest! Neither side giving an inch.", "Cool head... strong arms... lovely work.", "This is why we love this game!"],
  near: ["Nearly there... nearly there!", "Bring him home, champ!", "He's in the final straight!"],
  wait: ["All quiet on the water... for now.", "The tension... is building.", "Patience, folks. The great ones wait.", "Somewhere down there... a fish is thinking about it.", "Steady... steady..."],
  fact: ["Fun fact, sports fans...", "From the commentary box...", "Here's one for the record books...", "Did you know, folks?", "And now, a word from the fish file..."],
} as const;
/** Jokes that only work for one fish, delivered with a perfectly straight face. */
export const PUNS: Record<string, readonly string[]> = {
  'Minnow': ["Small fish... BIG finish!"], 'Perch': ["He's been knocked... clean off his perch!"], 'Sooty Grunter': ["He grunted... you won!"], 'Bream': ["You wouldn't read about it... the BREAM team wins again!", "Is this real... or just a bream?!"], 'Catfish': ["Ladies and gentlemen... that is the cat's whiskers!", "A purr-fect ten from the judges!"],
  'Barramundi': ["Barra... BOOM! What a barra!", "That is... un-barra-LIEVABLE!"], 'Mangrove Jack': ["And he's hit... the JACK-pot!"], 'Sand Whiting': ["Folks... that was worth the whiting for!", "No more whiting around!"], 'Flathead': ["He's caught that one... flat out!", "And the flathead... falls flat!"], 'Giant Queenfish': ["All rise... for the QUEEN!", "A royal catch, ladies and gentlemen!"],
  'Coral Trout': ["A champion performance... no TROUT about it!", "UNBELIEVABLE! And there's no trout about it!"], 'Red Emperor': ["The emperor... has met his match!"], 'Spanish Mackerel': ["Holy mackerel... it IS a mackerel!"], 'Golden Snapper': ["Going for gold... and he GETS it!", "It's a golden moment, folks!"], 'Giant Trevally': ["The giant... has FALLEN! What a win!"], 'Black Marlin': ["Magnificent! No... MARLIN-ificent!"],
};
