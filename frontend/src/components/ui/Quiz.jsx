import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, Check, RotateCcw, X } from 'lucide-react'
import AnimatedNumber from '../motion/AnimatedNumber'
import Expandable from '../motion/Expandable'
import { EASE } from '../../lib/motion'

/** One question at a time, with the reason shown after each answer. */
export default function Quiz({ questions }) {
  const [answers, setAnswers] = useState([])   // the option chosen for each question so far
  const [at, setAt] = useState(0)
  const finished = at >= questions.length
  const item = questions[at]
  const chosen = answers[at]
  const answered = chosen !== undefined
  const score = answers.filter((answer, index) => answer === questions[index].answer).length

  const tone = (index) => {
    if (!answered) return 'border-surface-border hover:border-ember-500/60 hover:bg-surface-hover/60'
    if (index === item.answer) return 'border-ember-500 bg-ember-500/10'
    return index === chosen ? 'border-bear bg-bear/10' : 'border-surface-border opacity-50'
  }

  return (
    <div className="space-y-5">
      <div className="flex gap-1" role="img" aria-label={`Question ${Math.min(at + 1, questions.length)} of ${questions.length}`}>
        {questions.map((question, index) => (
          <span key={question.question} className="h-1 flex-1 overflow-hidden bg-surface-hover">
            <motion.span
              className={`block h-full origin-left ${answers[index] === question.answer ? 'bg-ember-500' : 'bg-bear'}`}
              initial={false} animate={{ scaleX: answers[index] === undefined ? 0 : 1 }} transition={{ duration: 0.4, ease: EASE }}
            />
          </span>
        ))}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={finished ? 'result' : at}
          initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }}
          transition={{ duration: 0.22, ease: EASE }}
        >
          {finished ? (
            <div className="py-6 text-center" role="status">
              <p className="font-display text-6xl font-semibold text-parchment"><AnimatedNumber value={score} from={0} /><span className="text-parchment-faint">/{questions.length}</span></p>
              <p className="mx-auto mt-3 max-w-md text-sm text-parchment-muted">
                {score === questions.length ? 'All correct. You read the market the way this site does.' : score >= questions.length / 2 ? 'A solid base. The modules above cover the ones you missed.' : 'Worth another look at the modules above, then try again.'}
              </p>
              <button type="button" className="btn-ghost mt-6" onClick={() => { setAnswers([]); setAt(0) }}><RotateCcw className="h-3.5 w-3.5" /> Start again</button>
            </div>
          ) : (
            <>
              <p className="eyebrow mb-2">Question {at + 1} of {questions.length}</p>
              <h3 className="mb-4 font-display text-xl font-semibold text-parchment">{item.question}</h3>
              <div className="space-y-2">
                {item.options.map((option, index) => (
                  <button
                    key={option} type="button" disabled={answered}
                    onClick={() => setAnswers([...answers, index])}
                    className={`flex w-full items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left text-sm text-parchment transition-all duration-200 ${tone(index)}`}
                  >
                    {option}
                    {answered && index === item.answer && <Check className="h-4 w-4 flex-shrink-0 text-ember-400" aria-label="Correct answer" />}
                    {answered && index === chosen && index !== item.answer && <X className="h-4 w-4 flex-shrink-0 text-bear" aria-label="Your answer" />}
                  </button>
                ))}
              </div>
              <div aria-live="polite">
                <Expandable open={answered}>
                  <div className="flex flex-wrap items-center justify-between gap-4 pt-4">
                    <p className="max-w-xl text-sm text-parchment-dim"><strong className="text-parchment">{chosen === item.answer ? 'Right.' : 'Not quite.'}</strong> {item.why}</p>
                    <button type="button" className="btn-primary" onClick={() => setAt(at + 1)}>
                      {at + 1 === questions.length ? 'See my score' : 'Next'} <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </Expandable>
              </div>
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
