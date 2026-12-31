export function unansweredQuestionNumbers(questions,answers={}){
 return questions.flatMap((question,index)=>{
  const selected=answers[index];
  const complete=question.type==='matrix'
   ?Array.isArray(selected)&&selected.length===question.o.length&&selected.every(value=>value===0||value===1)
   :Array.isArray(selected)&&selected.length>0;
  return complete?[]:[index+1];
 });
}
