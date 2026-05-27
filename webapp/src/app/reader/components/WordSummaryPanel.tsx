// 'use client';
// 
// import { useMemo, useCallback } from 'react';
// import { useVocabularyStore } from '@/store/vocabularyStore';
// 
// interface WordSummaryPanelProps {
//   isOpen: boolean;
//   onClose: () => void;
// }
// 
// export default function WordSummaryPanel({ isOpen, onClose }: WordSummaryPanelProps) {
//   const lookedUpThisSession = useVocabularyStore(s => s.lookedUpThisSession);
//   const newWords = useMemo(() =>
//     Array.from(lookedUpThisSession.values())
//       .sort((a, b) => b.lastSeen - a.lastSeen),
//     [lookedUpThisSession]
//   );
// 
//   const handleBackdropClick = useCallback((e: React.MouseEvent) => {
//     if (e.target === e.currentTarget) onClose();
//   }, [onClose]);
// 
//   if (!isOpen) return null;
// 
//   return (
//     <div className="fixed inset-0 z-50 flex justify-end" onClick={handleBackdropClick}>
//       <div className="absolute inset-0 bg-black/20" />
//       <div className="relative w-80 max-w-[85vw] h-full bg-base-100 shadow-xl overflow-y-auto">
//         <div className="sticky top-0 bg-base-100 border-b border-base-300 px-4 py-3 flex items-center justify-between">
//           <h2 className="text-sm font-semibold">Looked up ({newWords.length})</h2>
//           <button onClick={onClose} className="btn btn-ghost btn-xs btn-square">×</button>
//         </div>
//         <div className="px-4 py-2">
//           {newWords.length === 0 ? (
//             <p className="text-sm text-base-content/50 py-4 text-center">
//               Click on words while reading to track them here.
//             </p>
//           ) : (
//             newWords.map(entry => (
//               <div key={`${entry.surfaceForm}_${entry.language}`} className="py-2 border-b border-base-300 last:border-b-0">
//                 <div className="flex items-center gap-2">
//                   <span className="font-medium text-base-content">{entry.surfaceForm}</span>
//                   {entry.lastTranslation && (
//                     <span className="text-sm text-base-content/60">{entry.lastTranslation}</span>
//                   )}
//                 </div>
//                 {entry.lastContext && (
//                   <p className="text-xs text-base-content/40 mt-1 italic line-clamp-2">{entry.lastContext}</p>
//                 )}
//                 {entry.lastSeen && (
//                   <p className="text-xs text-base-content/30 mt-0.5">
//                     {new Date(entry.lastSeen).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
//                   </p>
//                 )}
//               </div>
//             ))
//           )}
//         </div>
//       </div>
//     </div>
//   );
// }
