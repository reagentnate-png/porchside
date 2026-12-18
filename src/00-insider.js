/* ============================================================
   "SOI Insider Year": the monthly content Lofty sends your sphere.
   From the SOI Insider Smart Plans playbook. Lofty sends the emails, letter
   and text; Porchside shows them so your calls line up with them.
   Week 1 owners & sellers · week 2 buyers · week 3 investors · week 4 community.
   ============================================================ */
const INSIDER = [
 { m: 'Jan', theme: 'A year from now',
   w: ['#lead_first_name#, where do you see yourself a year from now?', 'What would your next home need to have?', 'Would one rental change your next 10 years?', 'A small thank-you for the new year'],
   letter: 'Where will you be living a year from now?',
   text: "Hi #lead_first_name#, it's #agent_first_name#. Quick new-year question: if your home could change one thing this year, what would it be? Just curious what's on your mind.",
   call: ['Happy new year. How were the holidays?', 'Ask: "If your home fit your life perfectly a year from now, what would be different?"', 'Listen for: space, location, budget, timing.', 'Close: "Do you know anyone planning a move this year?"'] },
 { m: 'Feb', theme: 'What your home does for you',
   w: ['Is your home working as hard as you are?', 'What would owning instead of renting mean for you?', 'Could real estate change your tax picture someday?', 'A little love for #lead_mailing_address_city#'],
   letter: 'What could your equity do for you?',
   text: "Hi #lead_first_name#, it's #agent_first_name#. Tax season question: have you ever wondered what your home's equity could do for you? Happy to show you where you stand, no pressure.",
   call: ["How's the new year going?", 'Ask: "Has your home come up in any money conversations lately? Equity, a renovation, a move?"', 'Offer: a quick look at where their equity stands.', 'Close: "Do you know anyone thinking about buying this year?"'] },
 { m: 'Mar', theme: 'Spring what-ifs',
   w: ['If you moved this spring, where would you go?', 'Picture your first spring in a new home', "What's your goal for this spring market?", 'What are you looking forward to this spring?'],
   letter: 'If you moved this spring, where would you go?',
   text: "Hi #lead_first_name#, it's #agent_first_name#. Spring question: if you could change one thing about where you live, what would it be? I love hearing what people dream about.",
   call: ['Ask about spring plans: travel, projects, family.', 'Ask: "Do you ever imagine moving, or making the house fit you better?"', 'Offer: help thinking it through, with no timeline needed.', 'Close: "Do you know anyone planning a spring move?"'] },
 { m: 'Apr', theme: 'Refresh or replace',
   w: ['What would make you fall in love with your home again?', 'What does "move-in ready" mean to you?', 'Would you rather buy finished or create value?', "Who's your favorite local pro?"],
   letter: 'Refresh it, or replace it?',
   text: "Hi #lead_first_name#, it's #agent_first_name#. Any spring projects on your list this year? If you're weighing one, I'm happy to tell you which ones tend to pay off.",
   call: ['Ask: "Any projects planned this year?"', 'Listen for frustration with the home: space, layout, upkeep.', 'Offer: vendor recommendations, and whether the project pays off locally.', 'Close: "Do you know anyone thinking about moving?"'] },
 { m: 'May', theme: 'The perfect move',
   w: ['What would the perfect move look like for you?', "Who do you know who's ready for a change?", 'Could your next home pay part of your mortgage?', 'Celebrating the graduates'],
   letter: 'Make your next move the easy one.',
   text: "Hi #lead_first_name#, it's #agent_first_name#. Moving season is here. Is a move anywhere on your radar this year, even a \"maybe someday\"?",
   call: ['Ask: "Anything new in the family? Jobs, kids, plans?"', 'Ask: "If you moved, what would the perfect move look like?"', 'Offer: options for timing a sale and a purchase.', 'Close: "Do you know anyone with a lease ending or a growing family?"'] },
 { m: 'Jun', theme: "Your neighborhood's future",
   w: ['How do you want #custom_field_Subdivision# to feel in five years?', 'What does the perfect neighborhood feel like to you?', 'Where do you think #lead_mailing_address_city# is headed?', 'Your favorite summer spot?'],
   letter: 'What do you hope your neighborhood looks like in five years?',
   text: "Hi #lead_first_name#, it's #agent_first_name#. Curious: what's one thing you'd love to see come to #lead_mailing_address_city#? I'm collecting ideas from neighbors.",
   call: ['Ask: "How do you feel about the way the neighborhood is changing?"', 'Listen for: plans to stay long-term, or thoughts of leaving.', "Offer: perspective on what changes could mean for their home's value.", 'Close: "Do you know anyone who\'d love to live in your area?"'] },
 { m: 'Jul', theme: 'Mid-year check-in',
   w: ['Halfway through the year: is your home still the right fit?', 'What would make this the year you buy?', 'Halfway check: are you on track with your money goals?', 'Before summer slips away'],
   letter: 'Perfect, close, or outgrowing it?',
   text: "Hi #lead_first_name#, it's #agent_first_name#. Mid-year check-in: in one word, how does your home fit your life right now? Perfect, close, or outgrowing it?",
   call: ["Mid-year check-in: how's the year going?", 'Ask: "Perfect, close, or outgrowing it?"', 'Follow their answer: plans, timing, what would need to change.', 'Close: "Do you know anyone who\'s outgrowing their place?"'] },
 { m: 'Aug', theme: 'The next three years',
   w: ['What will your family need from your home in three years?', 'Where do you want to put down roots?', 'Who will your future renters be?', 'Good luck to the students'],
   letter: 'Will your home still fit in three years?',
   text: "Hi #lead_first_name#, it's #agent_first_name#. Back-to-school question: is your home still working for your family's routine, or starting to feel tight?",
   call: ["Ask how everyone's doing as the school year starts.", 'Ask: "Will the house still fit in three years?"', 'Listen for: space, stairs, aging parents, a home office.', 'Close: "Do you know anyone trying to move before next school year?"'] },
 { m: 'Sep', theme: 'Rate check',
   w: ['Is your mortgage rate keeping you from the life you want?', 'What monthly payment would let you sleep at night?', 'What if the property qualified for the loan, not you?', 'Fall is here'],
   letter: "If your rate weren't a factor, would you move?",
   text: "Hi #lead_first_name#, it's #agent_first_name#. Honest question: is your mortgage rate the only thing keeping you in your current home? If so, I'd love to show you some options.",
   call: ['Ask: "Does your current rate make you feel stuck?"', 'Ask: "If it didn\'t matter, would you move? Where?"', 'Offer: a no-pressure payment comparison with your lender partner.', 'Close: "Do you know anyone waiting on rates to buy?"'] },
 { m: 'Oct', theme: 'Love it or maintain it',
   w: ['Do you love your home, or just maintain it?', 'How much home do you want to take care of?', 'Hands-on landlord or hands-off investor?', 'Happy Halloween'],
   letter: 'Love it, or just maintain it?',
   text: "Hi #lead_first_name#, it's #agent_first_name#. Getting the house ready for winter? If you need a trusted pro for anything, reply and I'll send a name.",
   call: ['Ask: "Getting ready for winter? Need any vendor recommendations?"', 'Ask: "Still loving the house, or mostly maintaining it?"', 'Listen for: thoughts of downsizing, or upkeep fatigue.', 'Close: "Do you know anyone feeling overwhelmed by their house?"'] },
 { m: 'Nov', theme: 'Gratitude',
   w: ['What are you most grateful for about your home?', 'Who are you grateful to have nearby?', 'What do you want to leave behind?', 'Thank you, #lead_first_name#'],
   letter: 'Thank you.',
   text: "Hi #lead_first_name#, it's #agent_first_name#. No reason for this text except to say thank you for being part of my year. Happy Thanksgiving!",
   call: ['Call just to say thanks. No ask.', 'Ask: "How are the holidays shaping up?"', 'Listen for: family changes and plans for next year.', 'If it fits naturally: "If you ever hear of someone thinking about a move, I\'d be honored to help."'] },
 { m: 'Dec', theme: 'Plan your next chapter',
   w: ["Let's plan your next chapter", "What's your home goal for next year?", 'What would one smart real estate move look like next year?', 'Happy holidays from my family to yours'],
   letter: 'Your next chapter starts here.',
   text: "Hi #lead_first_name#, it's #agent_first_name#. I'm doing year-end Equity and Options Reviews: 20 minutes, no pressure. Want one before January? Reply REVIEW.",
   call: ['Happy holidays.', 'Offer the year-end Equity and Options Review.', 'Ask: "What do you want next year to look like?"', 'Close: "Do you know anyone with a big move planned for next year?"'] }
];
const INSIDER_WEEKS = ['Owners and sellers', 'Buyers', 'Investors', 'Community, no ask'];
const INSIDER_DAYS = [0, 7, 14, 21]; // emails go out on the 1st, 8th, 15th and 22nd; letter day 2, text day 8
/* Lofty variables -> Porchside merge fields, so texts and scripts fill in here too */
const fromLofty = s => String(s || '').replace(/#lead_first_name#/g, '{first}').replace(/#agent_first_name#/g, '{agentfirst}').replace(/#lead_mailing_address_city#/g, '{city}').replace(/#custom_field_Subdivision#/g, 'your neighborhood').replace(/#lead_mailing_address_street#/g, '{street}');
const insiderNow = (d = new Date()) => INSIDER[d.getMonth()];
const insiderWeek = (d = new Date()) => Math.min(3, Math.floor((d.getDate() - 1) / 7));
