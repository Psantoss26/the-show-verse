// Cola de precargas: lanza las tareas en orden, con un máximo a la vez.
//
// Pedirlas todas juntas reparte la red entre ellas, y lo que el usuario pulsa
// en ese momento llega el último; de una en una y en reposo, las del final
// tardan muchos segundos. Con pocas a la vez, lo pulsado apenas compite.

/** Nunca rechaza: devuelve cuántas tareas han fallado. */
export function runPreloadQueue(tasks, limit = 2) {
  let index = 0;
  let failed = 0;
  const worker = async () => {
    while (index < tasks.length) {
      const task = tasks[index++];
      try {
        await task();
      } catch {
        failed += 1;
      }
    }
  };
  const workers = Array.from({ length: Math.min(limit, tasks.length) }, worker);
  return Promise.all(workers).then(() => failed);
}
