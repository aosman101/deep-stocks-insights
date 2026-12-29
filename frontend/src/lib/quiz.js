/** Questions for the Learn page. Every answer is explained somewhere on that page. */
export const QUIZ = [
  {
    question: 'This site shows a forecast of ±3% for the next day. What does it tell you?',
    options: ['The price should rise about 3%', 'A typical move is about 3%, up or down', 'The price cannot move more than 3%'],
    answer: 1,
    why: 'The main forecast is about the size of a move, never its direction. Bigger moves can still happen.',
  },
  {
    question: 'An asset often swings 3% in a day. What is the trouble with a 1% stop-loss?',
    options: ['Ordinary movement will probably hit it', 'It risks too much money', 'Nothing, tighter is always safer'],
    answer: 0,
    why: 'A stop should mean your idea was wrong. One that sits inside normal daily noise closes good trades too.',
  },
  {
    question: 'What should you decide before entering a trade?',
    options: ['How much you hope to make', 'How much you are willing to lose', 'Which candle pattern it is'],
    answer: 1,
    why: 'Set the loss you can accept, then work out the position size from the distance to the stop.',
  },
  {
    question: 'ADX is below 20. What does that often mean?',
    options: ['A strong up-trend', 'A strong down-trend', 'A choppy market without a clear trend'],
    answer: 2,
    why: 'ADX measures how strong a trend is, not which way it goes. Below 20 there is often no trend to follow.',
  },
  {
    question: 'Why test a model walk-forward, on later prices it never saw?',
    options: ['It makes the results look better', 'It stops the model from peeking at the future', 'It is quicker to run'],
    answer: 1,
    why: 'If future prices leak into the training, the test looks great and real results disappoint.',
  },
  {
    question: 'A model was right 52% of the time, and always guessing “up” was right 54%. Is it useful for direction?',
    options: ['Yes, it beats 50%', 'No, plain guessing did better', 'Yes, if you trade more often'],
    answer: 1,
    why: 'A model earns its place only by beating the simplest guess. That is the test behind “No proven edge” here.',
  },
]
