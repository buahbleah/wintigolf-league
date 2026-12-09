/**
 * Ein Bild vom Gerät auf eine vernünftige Grösse bringen.
 *
 * Ein Handyfoto hat gerne vier Megabyte. Was hier hochgeht, liegt danach in
 * der Datenbank und geht bei jedem Ansehen wieder durchs Netz — darum wird es
 * vorher verkleinert, auf dem Gerät, wo die Rechenzeit nichts kostet.
 *
 * Dieselbe Rechnung steht noch dreimal in einzelnen Screens (Beleg, Scorecard,
 * Profilbild). Die hier ist die gemeinsame; die anderen sind noch nicht
 * umgestellt, damit diese Änderung nicht an drei funktionierenden Stellen
 * gleichzeitig zieht.
 */
export function shrinkToDataUrl(file: File, maxEdge: number, quality = 0.78): Promise<string> {
  return new Promise((done, failed) => {
    const reader = new FileReader()
    reader.onerror = () => failed(new Error('Die Datei liess sich nicht lesen.'))
    reader.onload = () => {
      const image = new Image()
      image.onerror = () => failed(new Error('Das war kein Bild.'))
      image.onload = () => {
        const scale = Math.min(1, maxEdge / Math.max(image.width, image.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(image.width * scale)
        canvas.height = Math.round(image.height * scale)
        const ctx = canvas.getContext('2d')
        if (!ctx) return failed(new Error('Das Gerät kann das Bild nicht umrechnen.'))
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
        done(canvas.toDataURL('image/jpeg', quality))
      }
      image.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}
