// Translations. The interface is written in English; this file swaps visible text, tooltips and placeholders.
// One line per text: English | Deutsch | Español | Français. {} stands for a name or number.
const WORDS = `
Select and move (V)|Auswählen und verschieben (V)|Seleccionar y mover (V)|Sélectionner et déplacer (V)
Select and move|Auswählen und verschieben|Seleccionar y mover|Sélectionner et déplacer
Razor: click a piece to cut it (B)|Klinge: Klick auf ein Stück schneidet es (B)|Cuchilla: haz clic en un trozo para cortarlo (B)|Rasoir : clique sur un morceau pour le couper (B)
Razor|Klinge|Cuchilla|Rasoir
Slip: other moment, same place (Y)|Slip: anderer Moment, gleiche Stelle (Y)|Slip: otro momento, mismo lugar (Y)|Slip : autre moment, même place (Y)
Slip|Slip (Inhalt verschieben)|Slip (mover contenido)|Slip (déplacer le contenu)
Slide: move a piece between its neighbours (U)|Slide: Stück zwischen seinen Nachbarn verschieben (U)|Slide: mover un trozo entre sus vecinos (U)|Slide : déplacer un morceau entre ses voisins (U)
Slide a piece|Slide (Stück verschieben)|Slide (mover trozo)|Slide (déplacer un morceau)
⚑ Marker|⚑ Marker|⚑ Marcador|⚑ Marqueur
Marker|Marker|Marcador|Marqueur
Set a marker at the playhead (Shift+M)|Marker am Abspielkopf setzen (Shift+M)|Poner un marcador en el cabezal (Mayús+M)|Poser un marqueur à la tête de lecture (Maj+M)
Magnetic|Magnetisch|Magnética|Magnétique
On: everything moves up when something is cut away. Off: gaps stay, scenes can be placed freely.|An: Alles rückt nach, wenn etwas wegfällt. Aus: Lücken bleiben, Szenen lassen sich frei legen.|Activado: todo avanza cuando se quita algo. Desactivado: los huecos se quedan y las escenas se colocan libremente.|Activé : tout se décale quand quelque chose est coupé. Désactivé : les vides restent et les scènes se placent librement.
Snap|Einrasten|Imán|Aimant
Dragged things stick to cuts, markers and the playhead|Gezogenes rastet an Schnitten, Markern und dem Abspielkopf ein|Lo que arrastras se pega a cortes, marcadores y cabezal|Ce que tu déplaces s’accroche aux coupes, aux marqueurs et à la tête de lecture
Tone and side|Klang und Seite|Tono y lado|Tonalité et côté
Bass|Bässe|Graves|Graves
Mids|Mitten|Medios|Médiums
Treble|Höhen|Agudos|Aigus
Reduce noise (in the export)|Rauschen verringern (im Export)|Reducir ruido (al exportar)|Réduire le bruit (à l’export)
Even out loudness (compressor)|Lautstärke angleichen (Kompressor)|Igualar volumen (compresor)|Égaliser le volume (compresseur)
Reset sound|Ton zurücksetzen|Restablecer sonido|Réinitialiser le son
Speed of this piece|Tempo dieses Stücks|Velocidad de este trozo|Vitesse de ce morceau
Speed|Tempo|Velocidad|Vitesse
Speed at the end|Tempo am Ende|Velocidad al final|Vitesse à la fin
Change the speed evenly (ramp)|Tempo gleichmäßig ändern (Rampe)|Cambiar la velocidad poco a poco (rampa)|Changer la vitesse progressivement (rampe)
Play backwards|Rückwärts abspielen|Reproducir al revés|Lire à l’envers
Crop and sharpness|Zuschnitt und Schärfe|Recorte y nitidez|Recadrage et netteté
Left edge|Linker Rand|Borde izquierdo|Bord gauche
Right edge|Rechter Rand|Borde derecho|Bord droit
Top edge|Oberer Rand|Borde superior|Bord haut
Bottom edge|Unterer Rand|Borde inferior|Bord bas
Blur|Weichzeichnen|Desenfocar|Flou
Sharpen|Schärfen|Enfocar|Accentuer
Solo|Solo|Solo|Solo
Solo: only hear this track|Solo: nur diese Spur hören|Solo: oír solo esta pista|Solo : n’entendre que cette piste
Gap|Lücke|Hueco|Vide
Double-click adds a volume point|Doppelklick setzt einen Lautstärke-Punkt|Doble clic añade un punto de volumen|Un double-clic ajoute un point de volume
Click: transition. Drag: move the cut.|Klick: Übergang. Ziehen: Schnitt verschieben.|Clic: transición. Arrastrar: mover el corte.|Clic : transition. Glisser : déplacer la coupe.
Note for this marker|Notiz zu diesem Marker|Nota para este marcador|Note pour ce marqueur
There is nothing more to show here.|Mehr Material gibt es hier nicht.|Aquí no hay más material.|Il n’y a rien de plus à montrer ici.
This piece has no room between its neighbours.|Dieses Stück hat zwischen seinen Nachbarn keinen Platz.|Este trozo no tiene sitio entre sus vecinos.|Ce morceau n’a pas de place entre ses voisins.
Move the playhead inside a scene.|Setze den Abspielkopf in eine Szene.|Pon el cabezal dentro de una escena.|Place la tête de lecture dans une scène.
Magnetic timeline: scenes move up and close gaps.|Magnetische Timeline: Szenen rücken nach und schließen Lücken.|Línea magnética: las escenas avanzan y cierran huecos.|Timeline magnétique : les scènes se décalent et ferment les vides.
Free timeline: scenes stay where you put them, gaps are black.|Freie Timeline: Szenen bleiben, wo du sie hinlegst. Lücken sind schwarz.|Línea libre: las escenas se quedan donde las pones, los huecos son negros.|Timeline libre : les scènes restent où tu les mets, les vides sont noirs.
Snapping is on.|Einrasten ist an.|El imán está activado.|L’aimant est activé.
Snapping is off.|Einrasten ist aus.|El imán está desactivado.|L’aimant est désactivé.
This tool needs linked tracks.|Dieses Werkzeug braucht verbundene Spuren.|Esta herramienta necesita pistas enlazadas.|Cet outil a besoin de pistes liées.
Select a piece first.|Wähle zuerst ein Stück aus.|Selecciona primero un trozo.|Sélectionne d’abord un morceau.
Delete it, but leave or close the gap the other way round|Löschen, aber die Lücke andersherum behandeln (lassen statt schließen)|Eliminar, pero tratando el hueco al revés|Supprimer, mais en traitant le vide à l’inverse
Tools: select, razor, slip, slide|Werkzeuge: Auswahl, Klinge, Slip, Slide|Herramientas: selección, cuchilla, slip, slide|Outils : sélection, rasoir, slip, slide
Set a marker or change its note|Marker setzen oder Notiz ändern|Poner un marcador o cambiar su nota|Poser un marqueur ou changer sa note
Previous or next marker|Voriger oder nächster Marker|Marcador anterior o siguiente|Marqueur précédent ou suivant
Other moment in the same place (slip)|Anderer Moment an derselben Stelle (Slip)|Otro momento en el mismo lugar (slip)|Autre moment à la même place (slip)
Alt + drag|Alt + Ziehen|Alt + arrastrar|Alt + glisser
Split here|Hier schneiden|Cortar aquí|Couper ici
Cut away everything before|Alles davor wegschneiden|Quitar todo lo anterior|Couper tout ce qui précède
Cut away everything after|Alles danach wegschneiden|Quitar todo lo posterior|Couper tout ce qui suit
Delete and close the gap|Löschen und Lücke schließen|Eliminar y cerrar el hueco|Supprimer et fermer le vide
Delete and leave a gap|Löschen und Lücke lassen|Eliminar y dejar hueco|Supprimer et laisser un vide
Close this gap|Diese Lücke schließen|Cerrar este hueco|Fermer ce vide
Move earlier|Nach vorne schieben|Mover antes|Avancer
Move later|Nach hinten schieben|Mover después|Reculer
Get faster|Schneller werden|Acelerar|Accélérer
Get slower|Langsamer werden|Frenar|Ralentir
More…|Mehr…|Más…|Plus…
Transition|Übergang|Transición|Transition
Picture|Bild|Imagen|Image
Turn right|Nach rechts drehen|Girar a la derecha|Tourner à droite
Turn left|Nach links drehen|Girar a la izquierda|Tourner à gauche
Upside down|Auf den Kopf stellen|Poner del revés|Mettre à l’envers
Reset position and size|Position und Größe zurücksetzen|Restablecer posición y tamaño|Réinitialiser position et taille
Previous keyframe|Voriger Keyframe|Keyframe anterior|Image clé précédente
Next keyframe|Nächster Keyframe|Keyframe siguiente|Image clé suivante
Animations…|Animationen…|Animaciones…|Animations…
Position, size, opacity…|Position, Größe, Deckkraft…|Posición, tamaño, opacidad…|Position, taille, opacité…
Crop, blur, sharpen…|Zuschneiden, Weichzeichnen, Schärfen…|Recortar, desenfocar, enfocar…|Recadrer, flouter, accentuer…
Colors…|Farben…|Colores…|Couleurs…
Volume point here|Lautstärke-Punkt hier|Punto de volumen aquí|Point de volume ici
Remove volume point|Lautstärke-Punkt entfernen|Quitar punto de volumen|Retirer le point de volume
Remove all volume points|Alle Lautstärke-Punkte entfernen|Quitar todos los puntos de volumen|Retirer tous les points de volume
Bass, mids, treble…|Bässe, Mitten, Höhen…|Graves, medios, agudos…|Graves, médiums, aigus…
Combine sounds|Töne kombinieren|Combinar sonidos|Combiner les sons
Text and logo|Text und Logo|Texto y logo|Texte et logo
Add logo…|Logo hinzufügen…|Añadir logo…|Ajouter un logo…
Edit text|Text bearbeiten|Editar texto|Modifier le texte
For the whole video|Im ganzen Video|En todo el vídeo|Pendant toute la vidéo
Add music…|Musik hinzufügen…|Añadir música…|Ajouter une musique…
Set a marker|Marker setzen|Poner un marcador|Poser un marqueur
Edit note…|Notiz bearbeiten…|Editar nota…|Modifier la note…
Delete marker|Marker löschen|Eliminar marcador|Supprimer le marqueur
Previous marker|Voriger Marker|Marcador anterior|Marqueur précédent
Next marker|Nächster Marker|Marcador siguiente|Marqueur suivant
Delete all markers|Alle Marker löschen|Eliminar todos los marcadores|Supprimer tous les marqueurs
Add videos…|Videos hinzufügen…|Añadir vídeos…|Ajouter des vidéos…
View|Ansicht|Vista|Affichage
Show the whole timeline|Ganze Timeline zeigen|Ver toda la línea de tiempo|Voir toute la timeline
Magnetic timeline|Magnetische Timeline|Línea magnética|Timeline magnétique
Snapping|Einrasten|Imán|Aimant
Linked tracks|Verbundene Spuren|Pistas enlazadas|Pistes liées
Export…|Exportieren…|Exportar…|Exporter…
Cut out|Ausschneiden|Cortar|Couper
Copy|Kopieren|Copiar|Copier
Paste|Einfügen|Pegar|Coller
Select all|Alles auswählen|Seleccionar todo|Tout sélectionner
Cut away everything before the playhead|Alles vor dem Abspielkopf wegschneiden|Quitar todo lo anterior al cabezal|Couper tout ce qui précède la tête de lecture
Cut away everything after the playhead|Alles nach dem Abspielkopf wegschneiden|Quitar todo lo posterior al cabezal|Couper tout ce qui suit la tête de lecture
Split|Schneiden|Cortar|Couper
Cleanup|Cleanup|Limpieza|Nettoyage
Clean up video|Video bereinigen|Limpiar vídeo|Nettoyer la vidéo
Try it on this picture|An diesem Bild testen|Probar en esta imagen|Tester sur cette image
Cleaning…|Wird bereinigt…|Limpiando…|Nettoyage…
Clean a DVR folder|DVR-Ordner bereinigen|Limpiar una carpeta DVR|Nettoyer un dossier DVR
Choose a folder, and all videos in it are cleaned. Your original files stay untouched.|Ordner wählen, und alle Videos darin werden bereinigt. Deine Originale bleiben unberührt.|Elige una carpeta y se limpian todos sus vídeos. Tus archivos originales no se tocan.|Choisis un dossier, et toutes ses vidéos sont nettoyées. Tes fichiers originaux restent intacts.
The clean copies go into the folder "{}" beside it. Your original files stay as they are.|Die sauberen Kopien kommen in den Ordner „{}“ daneben. Deine Originale bleiben, wie sie sind.|Las copias limpias van a la carpeta "{}", al lado. Tus archivos originales no cambian.|Les copies propres vont dans le dossier « {} », à côté. Tes fichiers originaux ne changent pas.
Only noise|Nur Rauschen|Solo ruido|Que du bruit
Checking the videos: {} of {}|Videos werden geprüft: {} von {}|Comprobando los vídeos: {} de {}|Vérification des vidéos : {} sur {}
Other folder|Anderer Ordner|Otra carpeta|Autre dossier
No videos in this folder.|Keine Videos in diesem Ordner.|No hay vídeos en esta carpeta.|Aucune vidéo dans ce dossier.
Clean copy exists|Saubere Kopie vorhanden|Ya hay copia limpia|Copie propre existante
Cannot be read|Nicht lesbar|No se puede leer|Illisible
Waiting|Wartet|En espera|En attente
Clean ✓|Sauber ✓|Limpio ✓|Propre ✓
Clean 1 video|1 Video bereinigen|Limpiar 1 vídeo|Nettoyer 1 vidéo
Clean {} videos|{} Videos bereinigen|Limpiar {} vídeos|Nettoyer {} vidéos
{} of {} videos are clean.|{} von {} Videos sind sauber.|{} de {} vídeos están limpios.|{} vidéos sur {} sont propres.
Your videos are clean!|Deine Videos sind sauber!|¡Tus vídeos están limpios!|Tes vidéos sont propres !
Estimated time: about {} s|Geschätzte Zeit: etwa {} s|Tiempo estimado: unos {} s|Temps estimé : environ {} s
About {} s left|Noch etwa {} s|Quedan unos {} s|Encore {} s environ
All your videos are muted, so the finished video has no sound.|Alle deine Videos sind stumm, das fertige Video hat also keinen Ton.|Todos tus vídeos están silenciados, así que el vídeo final no tendrá sonido.|Toutes tes vidéos sont muettes, la vidéo finale n’aura donc pas de son.
Turn the sound on|Ton einschalten|Activar el sonido|Activer le son
Continue in the background|Im Hintergrund weitermachen|Continuar en segundo plano|Continuer en arrière-plan
Cleaning up the video|Video wird bereinigt|Limpiando el vídeo|Nettoyage de la vidéo
Your video is clean!|Dein Video ist sauber!|¡Tu vídeo está limpio!|Ta vidéo est propre !
Before|Vorher|Antes|Avant
After|Nachher|Después|Après
Before / after|Vorher / Nachher|Antes / después|Avant / après
Compare before and after|Vorher und nachher vergleichen|Comparar antes y después|Comparer avant et après
Weakest|Schwächstes|El más débil|Le plus faible
Medium|Mittel|Medio|Moyen
Strongest|Stärkstes|El más potente|Le plus puissant
Quality|Qualität|Calidad|Qualité
PC usage|PC-Last|Uso del PC|Charge du PC
Time|Dauer|Tiempo|Durée
Model selection|Modellauswahl|Selección de modelo|Choix du modèle
Compare with {}|Mit {} vergleichen|Comparar con {}|Comparer avec {}
The newest and best model. It also repairs badly damaged spots with the pictures before and after. It takes the longest.|Das neueste und beste Modell. Es repariert auch stark gestörte Stellen mit den Bildern davor und danach. Es braucht am längsten.|El modelo más nuevo y mejor. También repara zonas muy dañadas con las imágenes de antes y después. Es el que más tarda.|Le modèle le plus récent et le meilleur. Il répare aussi les zones très abîmées avec les images d’avant et d’après. C’est le plus long.
This video could not be stored in the browser. You can go on working, but do not close this page before the export. Check the free space on your drive, and copy videos from a memory card to the device first.|Dieses Video konnte nicht im Browser gespeichert werden. Du kannst weiterarbeiten, aber schließ die Seite nicht vor dem Export. Prüf den freien Speicherplatz und kopiere Videos von einer Speicherkarte zuerst auf das Gerät.|No se pudo guardar este vídeo en el navegador. Puedes seguir trabajando, pero no cierres la página antes de exportar. Comprueba el espacio libre y copia antes los vídeos de la tarjeta al dispositivo.|Cette vidéo n’a pas pu être enregistrée dans le navigateur. Tu peux continuer, mais ne ferme pas la page avant l’export. Vérifie l’espace libre et copie d’abord les vidéos de la carte sur l’appareil.
Lens|Linse|Lente|Objectif
Lens correction|Linsenkorrektur|Corrección de lente|Correction de l’objectif
A little|Ein wenig|Un poco|Un peu
FPV camera|FPV-Kamera|Cámara FPV|Caméra FPV
Strong|Stark|Fuerte|Fort
Strength|Stärke|Intensidad|Intensité
Straightens the bent edges of wide-angle FPV cameras. The picture loses a little at its edges.|Macht die gebogenen Ränder von Weitwinkel-FPV-Kameras gerade. Am Rand geht etwas Bild verloren.|Endereza los bordes curvos de las cámaras FPV gran angular. Se pierde un poco de imagen en los bordes.|Redresse les bords courbés des caméras FPV grand angle. On perd un peu d’image sur les bords.
Move the slider until straight things, such as house walls, look straight.|Schieb den Regler, bis gerade Dinge wie Hauswände gerade aussehen.|Mueve el control hasta que las cosas rectas, como paredes, se vean rectas.|Déplace le curseur jusqu’à ce que les lignes droites, comme les murs, paraissent droites.
Testing once what is fastest on this computer. This can take a minute: {} s|Einmaliger Test, was auf diesem Gerät am schnellsten ist. Das kann eine Minute dauern: {} s|Prueba única de lo más rápido en este equipo. Puede tardar un minuto: {} s|Test unique pour trouver le plus rapide sur cet appareil. Cela peut durer une minute : {} s
Loading the model. The first time takes longer: {} s|Modell wird geladen. Beim ersten Mal dauert es länger: {} s|Cargando el modelo. La primera vez tarda más: {} s|Chargement du modèle. La première fois est plus longue : {} s
Getting ready: {} s|Wird vorbereitet: {} s|Preparando: {} s|Préparation : {} s
Testing once how the cleanup runs fastest on this computer. You can go on working.|Einmaliger Test, wie das Cleanup auf diesem Gerät am schnellsten läuft. Du kannst weiterarbeiten.|Prueba única para que la limpieza vaya lo más rápido posible en este equipo. Puedes seguir trabajando.|Test unique pour que le nettoyage soit le plus rapide possible sur cet appareil. Tu peux continuer à travailler.
The cleanup is ready.|Das Cleanup ist bereit.|La limpieza está lista.|Le nettoyage est prêt.
Soren 1.1 only works in the downloaded version.|Soren 1.1 funktioniert nur in der heruntergeladenen Version.|Soren 1.1 solo funciona en la versión descargada.|Soren 1.1 ne fonctionne que dans la version téléchargée.
The cleanup model could not be loaded.|Das Modell zum Bereinigen konnte nicht geladen werden.|No se pudo cargar el modelo de limpieza.|Le modèle de nettoyage n’a pas pu être chargé.
The lightest and weakest model. It keeps the picture natural, but black and white specks can stay.|Das leichteste und schwächste Modell. Das Bild bleibt natürlich, schwarze und weiße Flecken können aber bleiben.|El modelo más ligero y más débil. La imagen se mantiene natural, pero pueden quedar motas blancas y negras.|Le modèle le plus léger et le plus faible. L’image reste naturelle, mais des taches noires et blanches peuvent rester.
Compare with|Vergleichen mit|Comparar con|Comparer avec
Compare with the original|Mit dem Original vergleichen|Comparar con el original|Comparer avec l’original
Automatic colors|Automatische Farben|Colores automáticos|Couleurs automatiques
Compare automatic colors…|Automatische Farben vergleichen…|Comparar los colores automáticos…|Comparer les couleurs automatiques…
Which colors do you like better?|Welche Farben gefallen dir besser?|¿Qué colores te gustan más?|Quelles couleurs préfères-tu ?
Without color grading|Ohne Color Grading|Sin corrección de color|Sans étalonnage
With color grading|Mit Color Grading|Con corrección de color|Avec étalonnage
With color grading and exposure|Mit Color Grading und Belichtung|Con corrección de color y exposición|Avec étalonnage et exposition
Click the picture you like better. You can change this later: right-click the video.|Klick auf das Bild, das dir besser gefällt. Du kannst es später ändern: Rechtsklick auf das Video.|Haz clic en la imagen que más te guste. Puedes cambiarlo después: clic derecho en el vídeo.|Clique sur l’image que tu préfères. Tu peux changer plus tard : clic droit sur la vidéo.
The colors of this video could not be read.|Die Farben dieses Videos konnten nicht gelesen werden.|No se pudieron leer los colores de este vídeo.|Impossible de lire les couleurs de cette vidéo.
Use the clean video|Bereinigtes Video verwenden|Usar el vídeo limpio|Utiliser la vidéo nettoyée
{} of {} will be cleaned|{} von {} werden bereinigt|Se limpiarán {} de {}|{} sur {} seront nettoyées
A part of this video is not cleaned yet.|Ein Teil dieses Videos ist noch nicht bereinigt.|Una parte de este vídeo aún no está limpia.|Une partie de cette vidéo n’est pas encore nettoyée.
Removes lines, noise and wrong colours from analog recordings with machine learning. Your original file stays as it is.|Entfernt Linien, Rauschen und falsche Farben aus analogen Aufnahmen mit Machine Learning. Deine Originaldatei bleibt unverändert.|Elimina líneas, ruido y colores erróneos de grabaciones analógicas con aprendizaje automático. Tu archivo original no se modifica.|Supprime les lignes, le bruit et les fausses couleurs des enregistrements analogiques par apprentissage automatique. Ton fichier d’origine reste intact.
This video is sharper than the cleanup can draw, so it would lose detail.|Dieses Video ist schärfer, als das Cleanup zeichnen kann. Es würde Details verlieren.|Este vídeo es más nítido de lo que la limpieza puede dibujar y perdería detalle.|Cette vidéo est plus nette que ce que le nettoyage peut produire : elle perdrait des détails.
{} is clean.|{} ist sauber.|{} está limpio.|{} est propre.
{} is still being cleaned up.|{} wird noch bereinigt.|{} todavía se está limpiando.|{} est encore en cours de nettoyage.
Cleaning up {} again…|{} wird erneut bereinigt…|Limpiando {} de nuevo…|Nouveau nettoyage de {}…
The cleanup stopped unexpectedly. Please try again.|Das Cleanup wurde unerwartet beendet. Bitte versuche es noch einmal.|La limpieza se detuvo inesperadamente. Inténtalo de nuevo.|Le nettoyage s’est arrêté de façon inattendue. Réessaie.
Full screen (F)|Vollbild (F)|Pantalla completa (F)|Plein écran (F)
Full screen|Vollbild|Pantalla completa|Plein écran
Which stick does what on your radio. Most pilots fly mode 2.|Welcher Stick an deiner Funke was macht. Die meisten fliegen Mode 2.|Qué hace cada stick en tu emisora. La mayoría vuela en modo 2.|Le rôle de chaque stick de ta radio. La plupart volent en mode 2.
How far the camera on the quad is tilted up. Separates roll from yaw.|Wie weit die Kamera am Quad nach oben zeigt. Trennt Roll von Yaw.|Cuánto apunta hacia arriba la cámara del dron. Separa roll y yaw.|L’inclinaison de la caméra du quad vers le haut. Sépare roll et yaw.
How far the sticks move in the picture. Raise it if you fly slow rates.|Wie weit sich die Sticks im Bild bewegen. Höher stellen, wenn du langsame Rates fliegst.|Cuánto se mueven los sticks en la imagen. Súbelo si vuelas con rates lentos.|L’amplitude des sticks à l’image. Augmente-la si tu voles avec des rates lents.
Looking for the on-screen display|OSD wird gesucht|Buscando el OSD|Recherche de l’OSD
Reading the video|Video wird gelesen|Leyendo el vídeo|Lecture de la vidéo
Sticks|Sticks|Sticks|Sticks
Look|Aussehen|Aspecto|Apparence
Radio|Funke|Emisora|Radio
Round|Rund|Redondo|Rond
Square|Eckig|Cuadrado|Carré
Trail|Schweif|Estela|Traînée
Trail length|Länge des Schweifs|Duración de la estela|Durée de la traînée
Trail strength|Stärke des Schweifs|Intensidad de la estela|Intensité de la traînée
Behind the stick tip|Hinter der Stick-Spitze|Detrás de la punta del stick|Derrière la pointe du stick
Stick to the center|Stick bis zur Mitte|Stick hasta el centro|Stick jusqu’au centre
Double-click: usual value|Doppelklick: üblicher Wert|Doble clic: valor habitual|Double-clic : valeur habituelle
How strongly the way of the sticks stays visible behind them.|Wie stark der Weg der Sticks hinter ihnen sichtbar bleibt.|Con qué fuerza se ve el recorrido detrás de los sticks.|Intensité de la trace laissée derrière les sticks.
How long the trail stays visible.|Wie lange der Schweif sichtbar bleibt.|Cuánto tiempo se ve la estela.|Durée pendant laquelle la traînée reste visible.
No background|Ohne Hintergrund|Sin fondo|Sans fond
Stick mode|Stick-Mode|Modo de sticks|Mode des sticks
Camera angle|Kamerawinkel|Ángulo de cámara|Angle de caméra
Stick travel|Stick-Ausschlag|Recorrido de sticks|Course des sticks
Calculating the sticks|Sticks werden berechnet|Calculando los sticks|Calcul des sticks
Your sticks are ready!|Deine Sticks sind fertig!|¡Tus sticks están listos!|Tes sticks sont prêts !
Add a video from the drone first.|Füge zuerst ein Video von der Drohne hinzu.|Añade primero un vídeo del dron.|Ajoute d’abord une vidéo du drone.
Shows your stick movements. They are calculated from how the quad turns and how the battery voltage drops.|Zeigt deine Stick-Bewegungen. Sie werden aus der Drehung des Quads und dem Voltage-Drop berechnet.|Muestra tus movimientos de sticks, calculados a partir del giro del dron y la caída de voltaje.|Affiche tes mouvements de sticks, calculés d’après la rotation du quad et la chute de tension.
No readable battery voltage in this video, so the throttle is only guessed.|In diesem Video ist keine Voltage lesbar, daher ist das Gas nur geschätzt.|No se puede leer el voltaje en este vídeo, así que el gas es solo una estimación.|Tension illisible dans cette vidéo : les gaz sont seulement estimés.
The video of these sticks is no longer in the project.|Das Video zu diesen Sticks ist nicht mehr im Projekt.|El vídeo de estos sticks ya no está en el proyecto.|La vidéo de ces sticks n’est plus dans le projet.
Add videos|Videos hinzufügen|Añadir vídeos|Ajouter des vidéos
Sound only|Nur Ton|Solo sonido|Son seul
Sync videos|Videos syncen|Sincronizar|Synchroniser
Portrait 9:16|Hochformat 9:16|Vertical 9:16|Vertical 9:16
Landscape 16:9|Querformat 16:9|Horizontal 16:9|Horizontal 16:9
Logos|Logos|Logos|Logos
Logo|Logo|Logo|Logo
Project ▾|Projekt ▾|Proyecto ▾|Projet ▾
Settings|Einstellungen|Ajustes|Réglages
Export|Exportieren|Exportar|Exporter
Add your videos to begin.|Füge deine Videos hinzu.|Añade tus vídeos para empezar.|Ajoute tes vidéos pour commencer.
Exporting your video|Dein Video wird exportiert|Exportando tu vídeo|Export de ta vidéo
Getting ready…|Wird vorbereitet…|Preparando…|Préparation…
Preparing texts and logos…|Texte und Logos werden vorbereitet…|Preparando textos y logos…|Préparation des textes et logos…
About {} seconds left|Noch etwa {} Sekunden|Quedan unos {} segundos|Encore {} secondes environ
About {} min left|Noch etwa {} Min.|Quedan unos {} min|Encore {} min environ
About {} h left|Noch etwa {} Std.|Quedan unas {} h|Encore {} h environ
Estimated time: measuring…|Geschätzte Zeit: wird gemessen…|Tiempo estimado: midiendo…|Temps estimé : mesure en cours…
Estimated time: about {} seconds|Geschätzte Zeit: etwa {} Sekunden|Tiempo estimado: unos {} segundos|Temps estimé : environ {} secondes
Estimated time: about {} min|Geschätzte Zeit: etwa {} Min.|Tiempo estimado: unos {} min|Temps estimé : environ {} min
Estimated time: about {} h|Geschätzte Zeit: etwa {} Std.|Tiempo estimado: unas {} h|Temps estimé : environ {} h
Almost done…|Fast fertig…|Casi listo…|Presque fini…
Finishing the file…|Datei wird fertiggestellt…|Terminando el archivo…|Finalisation du fichier…
Stopping…|Wird abgebrochen…|Deteniendo…|Arrêt…
Cancel export|Export abbrechen|Cancelar exportación|Annuler l’export
Play|Abspielen|Reproducir|Lire
Pause|Pause|Pausa|Pause
Cut|Schneiden|Cortar|Couper
Undo|Rückgängig|Deshacer|Annuler
Redo|Wiederholen|Rehacer|Rétablir
Cut the selected video here (M)|Gewähltes Video hier schneiden (M)|Cortar aquí el vídeo elegido (M)|Couper ici la vidéo choisie (M)
Drop your videos here|Videos hierher ziehen|Arrastra tus vídeos aquí|Dépose tes vidéos ici
1. Add action cam, handcam or DVR|1. Action-Cam, Handcam oder DVR hinzufügen|1. Añade action cam, handcam o DVR|1. Ajoute action cam, handcam ou DVR
2. Press Sync videos|2. „Videos syncen“ drücken|2. Pulsa Sincronizar|2. Clique sur Synchroniser
3. Export|3. Exportieren|3. Exporta|3. Exporte
Export video|Video exportieren|Exportar vídeo|Exporter la vidéo
Instagram Reel|Instagram Reel|Reel de Instagram|Reel Instagram
Export for Instagram|Für Instagram exportieren|Exportar para Instagram|Exporter pour Instagram
Upload as Instagram Reel|Als Instagram Reel hochladen|Subir como Reel de Instagram|Publier en Reel Instagram
Full HD, 30 frames per second, H.264. When the video is ready, one tap hands it to Instagram, and you post it there.|Full HD, 30 Bilder pro Sekunde, H.264. Ist das Video fertig, geht es mit einem Tipp zu Instagram, und du postest es dort.|Full HD, 30 imágenes por segundo, H.264. Cuando el vídeo esté listo, un toque lo pasa a Instagram y lo publicas allí.|Full HD, 30 images par seconde, H.264. Quand la vidéo est prête, un appui l’envoie à Instagram, et tu la publies là-bas.
Reels are portrait. Your video is landscape; switch to 9:16 above the preview to fill the screen.|Reels sind im Hochformat. Dein Video ist im Querformat; stell über der Vorschau 9:16 ein, damit es den Bildschirm füllt.|Los Reels son verticales. Tu vídeo es horizontal; elige 9:16 encima de la vista previa para llenar la pantalla.|Les Reels sont en portrait. Ta vidéo est en paysage ; choisis 9:16 au-dessus de l’aperçu pour remplir l’écran.
Instagram opens in your browser. Press "Create" there and drag the video in from the folder. It becomes a Reel.|Instagram öffnet sich im Browser. Klick dort auf „Erstellen“ und zieh das Video aus dem Ordner hinein. Es wird ein Reel.|Instagram se abre en el navegador. Pulsa «Crear» y arrastra el vídeo desde la carpeta. Se convierte en un Reel.|Instagram s’ouvre dans le navigateur. Clique sur « Créer » et glisse la vidéo depuis le dossier. Elle devient un Reel.
Instagram opens with your video. Choose "Reel" there.|Instagram öffnet sich mit deinem Video. Wähle dort „Reel“.|Instagram se abre con tu vídeo. Elige «Reel».|Instagram s’ouvre avec ta vidéo. Choisis « Reel ».
Choose Instagram in the list, then "Reel".|Wähle in der Liste Instagram, dann „Reel“.|Elige Instagram en la lista y luego «Reel».|Choisis Instagram dans la liste, puis « Reel ».
This browser cannot hand the video over. Save it and add it in Instagram.|Dieser Browser kann das Video nicht übergeben. Speichere es und füge es in Instagram hinzu.|Este navegador no puede pasar el vídeo. Guárdalo y añádelo en Instagram.|Ce navigateur ne peut pas transmettre la vidéo. Enregistre-la et ajoute-la dans Instagram.
Instagram is not installed. The video is saved on your phone.|Instagram ist nicht installiert. Das Video ist auf deinem Handy gespeichert.|Instagram no está instalado. El vídeo está guardado en tu teléfono.|Instagram n’est pas installé. La vidéo est enregistrée sur ton téléphone.
Save|Speichern|Guardar|Enregistrer
Saved|Gespeichert|Guardado|Enregistré
Saving failed|Speichern fehlgeschlagen|Error al guardar|Échec de l’enregistrement
File type|Dateityp|Tipo de archivo|Type de fichier
Resolution|Auflösung|Resolución|Résolution
Full HD (1080p)|Full HD (1080p)|Full HD (1080p)|Full HD (1080p)
Frames per second|Bilder pro Sekunde|Fotogramas por segundo|Images par seconde
Small file|Kleine Datei|Archivo pequeño|Petit fichier
Good|Gut|Buena|Bonne
Best|Beste|Máxima|Maximale
Custom|Eigene|Personalizada|Personnalisée
Advanced|Erweitert|Avanzado|Avancé
Data rate (Mbps)|Datenrate (Mbps)|Velocidad de datos (Mbps)|Débit (Mbps)
Compression|Kompression|Compresión|Compression
H.264 (plays everywhere)|H.264 (läuft überall)|H.264 (compatible con todo)|H.264 (compatible partout)
H.265 (smaller file)|H.265 (kleinere Datei)|H.265 (archivo más pequeño)|H.265 (fichier plus petit)
MP4 (plays everywhere)|MP4 (läuft überall)|MP4 (compatible con todo)|MP4 (compatible partout)
GIF (no sound)|GIF (ohne Ton)|GIF (sin sonido)|GIF (sans son)
MP3 (sound only)|MP3 (nur Ton)|MP3 (solo sonido)|MP3 (son seul)
Match clips|Clips zuordnen|Emparejar clips|Associer des clips
Match clips…|Clips zuordnen…|Emparejar clips…|Associer des clips…
Find which DVR, action cam and stick cam clips belong together|Findet heraus, welche DVR-, Action-Cam- und Stickcam-Clips zusammengehören|Descubre qué clips de DVR, cámara de acción y stick cam van juntos|Trouve quels clips DVR, action cam et stick cam vont ensemble
Add your clips to the right column. Then click the clip you want matches for.|Lade deine Clips in die passende Spalte. Klick dann den Clip an, zu dem du etwas suchst.|Añade tus clips a su columna. Luego pulsa el clip para el que buscas pareja.|Ajoute tes clips dans la bonne colonne. Clique ensuite sur le clip de référence.
Stick cam|Stickcam|Stick cam|Stick cam
Add|Hinzufügen|Añadir|Ajouter
Back|Zurück|Atrás|Retour
Drop files here|Dateien hier reinziehen|Suelta archivos aquí|Dépose les fichiers ici
Find matching DVR|Passendes DVR finden|Buscar DVR que encaja|Trouver le DVR correspondant
Find matching action footage|Passende Action-Cam finden|Buscar cámara de acción|Trouver l’action cam correspondante
Find matching stick cam|Passende Stickcam finden|Buscar stick cam|Trouver la stick cam correspondante
Find all|Alles finden|Buscar todo|Tout trouver
Click the clip you want matches for.|Klick den Clip an, zu dem du etwas suchst.|Pulsa el clip para el que buscas pareja.|Clique sur le clip de référence.
{} s left at most|Noch höchstens {} s|Quedan como mucho {} s|Encore {} s au maximum
{} min left at most|Noch höchstens {} min|Quedan como mucho {} min|Encore {} min au maximum
Almost done|Gleich fertig|Casi listo|Presque fini
Remove all clips|Alle Clips entfernen|Quitar todos los clips|Retirer tous les clips
Empties the list only. Your video files stay where they are.|Leert nur die Liste. Deine Videodateien bleiben, wo sie sind.|Solo vacía la lista. Tus archivos de vídeo se quedan donde están.|Vide seulement la liste. Tes fichiers vidéo restent en place.
Looking for matches to {}|Suche passend zu {}|Buscando pareja para {}|Recherche pour {}
Looking for the other parts of the DVR recording|Suche die weiteren Teile der DVR-Aufnahme|Buscando las otras partes de la grabación DVR|Recherche des autres parties de l’enregistrement DVR
Follows on|Schließt an|A continuación|À la suite
1 file cannot be read.|1 Datei ist nicht lesbar.|1 archivo no se puede leer.|1 fichier est illisible.
{} files cannot be read.|{} Dateien sind nicht lesbar.|{} archivos no se pueden leer.|{} fichiers sont illisibles.
Use this|Diesen nehmen|Usar este|Utiliser celui-ci
Use anyway|Trotzdem nehmen|Usar igualmente|Utiliser quand même
Remove from list|Aus der Liste entfernen|Quitar de la lista|Retirer de la liste
Several clips fit. Pick one.|Mehrere Clips passen. Nimm einen.|Encajan varios clips. Elige uno.|Plusieurs clips correspondent. Choisis-en un.
Stopped.|Abgebrochen.|Detenido.|Arrêté.
No clip fits for sure. You can still pick one by hand.|Kein Clip passt sicher. Du kannst einen von Hand nehmen.|Ningún clip encaja con seguridad. Puedes elegir uno a mano.|Aucun clip ne correspond avec certitude. Tu peux en choisir un à la main.
Matching clips found and synced. Check the preview.|Passende Clips gefunden und synchronisiert. Prüfe die Vorschau.|Clips encontrados y sincronizados. Revisa la vista previa.|Clips trouvés et synchronisés. Vérifie l’aperçu.
Layouts|Layouts|Diseños|Dispositions
My layouts|Meine Layouts|Mis diseños|Mes dispositions
My layout|Mein Layout|Mi diseño|Ma disposition
+ New layout|+ Neues Layout|+ Nuevo diseño|+ Nouvelle disposition
New layout|Neues Layout|Nuevo diseño|Nouvelle disposition
Edit layout|Layout bearbeiten|Editar diseño|Modifier la disposition
Delete layout|Layout löschen|Borrar diseño|Supprimer la disposition
Name of the layout|Name des Layouts|Nombre del diseño|Nom de la disposition
Bring to front|Nach vorne|Traer al frente|Mettre devant
Fill the screen|Ganzes Bild|Pantalla completa|Plein écran
Drag to move, pull the corners to resize. Hold Alt to turn off snapping.|Ziehen verschiebt, die Ecken ändern die Größe. Alt halten schaltet das Einrasten aus.|Arrastra para mover, tira de las esquinas para cambiar el tamaño. Alt desactiva el ajuste.|Glisse pour déplacer, tire les coins pour redimensionner. Alt désactive l’aimant.
Save layout|Layout speichern|Guardar diseño|Enregistrer
Save logos and texts in this layout|Logos und Texte in diesem Layout speichern|Guardar logos y textos en este diseño|Enregistrer logos et textes dans cette disposition
Position, size and animation are saved, too|Position, Größe und Animation werden mitgespeichert|También se guardan la posición, el tamaño y la animación|La position, la taille et l’animation sont aussi enregistrées
Saved with the layout. It brings them along whenever you choose it.|Im Layout gespeichert. Es bringt sie jedes Mal mit, wenn du es auswählst.|Guardado con el diseño. Aparecerán cada vez que lo elijas.|Enregistré avec la disposition. Ils reviennent chaque fois que tu la choisis.
The layout has no logos and texts anymore.|Das Layout hat keine Logos und Texte mehr.|El diseño ya no tiene logos ni textos.|La disposition n’a plus de logos ni de textes.
Layout saved.|Layout gespeichert.|Diseño guardado.|Disposition enregistrée.
Text|Text|Texto|Texte
Your text|Dein Text|Tu texto|Ton texte
+ Add text|+ Text hinzufügen|+ Añadir texto|+ Ajouter du texte
Add text|Text hinzufügen|Añadir texto|Ajouter du texte
Text and logos appear here|Texte und Logos erscheinen hier|Aquí aparecen textos y logos|Les textes et logos apparaissent ici
Font|Schrift|Fuente|Police
Color|Farbe|Color|Couleur
Bold|Fett|Negrita|Gras
Italic|Kursiv|Cursiva|Italique
Outline|Umrandung|Contorno|Contour
Outline color|Farbe der Umrandung|Color del contorno|Couleur du contour
Shadow|Schatten|Sombra|Ombre
Background|Hintergrund|Fondo|Fond
Background color|Hintergrundfarbe|Color de fondo|Couleur de fond
Use for all pieces|Für alle Stücke|Para todos los trozos|Pour tous les morceaux
Music|Musik|Música|Musique
+ Add music|+ Musik hinzufügen|+ Añadir música|+ Ajouter de la musique
Your music|Deine Musik|Tu música|Ta musique
Search your music|Deine Musik durchsuchen|Buscar en tu música|Chercher dans ta musique
Find music|Musik finden|Buscar música|Trouver de la musique
New in your downloads|Neu in deinen Downloads|Nuevo en tus descargas|Nouveau dans tes téléchargements
Your music appears here. Add files or drop them onto the window.|Deine Musik erscheint hier. Füge Dateien hinzu oder zieh sie ins Fenster.|Tu música aparece aquí. Añade archivos o suéltalos en la ventana.|Ta musique apparaît ici. Ajoute des fichiers ou dépose-les dans la fenêtre.
Nothing found.|Nichts gefunden.|Nada encontrado.|Rien trouvé.
Opens in your browser. Download a song there and it shows up here. Only use music you are allowed to use.|Öffnet sich im Browser. Lade dort einen Song herunter, dann taucht er hier auf. Nimm nur Musik, die du verwenden darfst.|Se abre en tu navegador. Descarga allí una canción y aparecerá aquí. Usa solo música permitida.|S’ouvre dans ton navigateur. Télécharge un titre et il apparaît ici. N’utilise que de la musique autorisée.
Music appears here|Musik erscheint hier|La música aparece aquí|La musique apparaît ici
Added to your music.|Zu deiner Musik hinzugefügt.|Añadido a tu música.|Ajouté à ta musique.
{} songs added to your music.|{} Songs zu deiner Musik hinzugefügt.|{} canciones añadidas.|{} titres ajoutés.
Cannot be read: {}|Nicht lesbar: {}|No se puede leer: {}|Illisible : {}
Listen|Anhören|Escuchar|Écouter
Add to your music|Zu deiner Musik|Añadir a tu música|Ajouter à ta musique
Remove from library|Aus der Bibliothek entfernen|Quitar de la biblioteca|Retirer de la bibliothèque
Remove?|Entfernen?|¿Quitar?|Retirer ?
This song is used in your video. Remove it there first.|Der Song ist in deinem Video. Entferne ihn dort zuerst.|La canción está en tu vídeo. Quítala allí primero.|Ce titre est dans ta vidéo. Retire-le d’abord.
Begin of the song|Anfang im Song|Inicio de la canción|Début du titre
From start to end of the video|Über das ganze Video|Durante todo el vídeo|Sur toute la vidéo
Remove from video|Aus dem Video entfernen|Quitar del vídeo|Retirer de la vidéo
Missing music: {}. Add it again or remove it.|Musik fehlt: {}. Füge sie neu hinzu oder entferne sie.|Falta música: {}.|Musique manquante : {}.
♪ Combine sounds|♪ Töne mischen|♪ Mezclar sonidos|♪ Mixer les sons
Sets the volume of all videos so that both quads are easy to hear|Stellt die Lautstärke so ein, dass man beide Quads gut hört|Ajusta el volumen para oír bien ambos sonidos|Règle le volume pour bien entendre les deux sons
Combining needs two videos with sound.|Zum Mischen braucht es zwei Videos mit Ton.|Se necesitan dos vídeos con sonido.|Il faut deux vidéos avec du son.
Listening to your videos…|Deine Videos werden angehört…|Escuchando tus vídeos…|Écoute de tes vidéos…
Sounds combined: {}|Töne gemischt: {}|Sonidos mezclados: {}|Sons mixés : {}
One of the videos has no sound to combine.|Eines der Videos hat keinen brauchbaren Ton.|Uno de los vídeos no tiene sonido útil.|Une des vidéos n’a pas de son utilisable.
Portrait, for Reels, TikTok and Shorts|Hochformat, für Reels, TikTok und Shorts|Vertical, para Reels, TikTok y Shorts|Vertical, pour Reels, TikTok et Shorts
Landscape, for YouTube|Querformat, für YouTube|Horizontal, para YouTube|Horizontal, pour YouTube
This layout is made for the other format, so the standard layout is used.|Dieses Layout ist für das andere Format, darum kommt das Standard-Layout.|Este diseño es para el otro formato, se usa el estándar.|Cette disposition est pour l’autre format, la standard est utilisée.
Syncing your videos|Deine Videos werden gesynct|Sincronizando tus vídeos|Synchronisation de tes vidéos
Synced!|Synchron!|¡Sincronizado!|Synchronisé !
Analyzing sound and movement|Ton und Bewegung werden verglichen|Analizando sonido y movimiento|Analyse du son et du mouvement
Your clip|Dein Clip|Tu clip|Ton clip
What are these clips?|Was sind das für Clips?|¿Qué clips son?|Quels sont ces clips ?
Detect automatically|Automatisch erkennen|Detectar automáticamente|Détecter automatiquement
All are DVR|Alles DVR|Todo DVR|Tout DVR
All are action cam|Alles Action-Cam|Todo action cam|Tout action cam
All are stick cam|Alles Stickcam|Todo stick cam|Tout stick cam
Clips to search|Clips zum Durchsuchen|Clips donde buscar|Clips à parcourir
Drop one clip here|Zieh hier einen Clip rein|Suelta aquí un clip|Dépose un clip ici
Drop all the clips that could match|Zieh alle Clips rein, die passen könnten|Suelta todos los clips que podrían encajar|Dépose tous les clips possibles
or click to choose|oder klicken zum Auswählen|o pulsa para elegir|ou clique pour choisir
Match|Match|Emparejar|Associer
Start with the one clip you want matches for.|Fang mit dem Clip an, zu dem du etwas suchst.|Empieza con el clip para el que buscas pareja.|Commence par le clip de référence.
Now add the clips to search through.|Jetzt die Clips dazu, die durchsucht werden sollen.|Ahora añade los clips donde buscar.|Ajoute maintenant les clips à parcourir.
Recognizing the cameras…|Kameras werden erkannt…|Reconociendo las cámaras…|Reconnaissance des caméras…
All clips come from the same kind of camera.|Alle Clips kommen von der gleichen Art Kamera.|Todos los clips son del mismo tipo de cámara.|Tous les clips viennent du même type de caméra.
Reading {} of {} files…|Lese {} von {} Dateien…|Leyendo {} de {} archivos…|Lecture de {} sur {} fichiers…
Match found!|Treffer!|¡Encontrado!|Trouvé !
{} matches found!|{} Treffer!|¡{} encontrados!|{} trouvés !
Drop one clip, then many. The matching ones are found and synced|Einen Clip rein, dann viele. Die passenden werden gefunden und gesynct|Suelta un clip y luego muchos. Los que encajan se encuentran y sincronizan|Dépose un clip, puis plusieurs. Les bons sont trouvés et synchronisés
Media|Medien|Medios|Médias
Layout|Layout|Diseño|Disposition
Transitions|Übergänge|Transiciones|Transitions
Animate|Animieren|Animar|Animer
Crossfade|Überblenden|Fundido|Fondu
Fade to black|Über Schwarz|Fundido a negro|Fondu au noir
Flash|Blitz|Destello|Flash
Wipe|Wischen|Barrido|Balayage
Slide|Schieben|Deslizar|Glisser
Slide up|Nach oben|Hacia arriba|Vers le haut
Circle|Kreis|Círculo|Cercle
Zoom|Zoom|Zoom|Zoom
Zoom in|Reinzoomen|Acercar|Zoom avant
Slide in|Reinschieben|Entrar|Entrer
Pop|Aufploppen|Pop|Pop
Zoom out|Rauszoomen|Alejar|Zoom arrière
Slide out|Rausschieben|Salir|Sortir
Slow zoom|Langsamer Zoom|Zoom lento|Zoom lent
Length|Länge|Duración|Durée
Use for all cuts|Für alle Schnitte|Para todos los cortes|Pour toutes les coupes
Remove all keyframes|Alle Keyframes entfernen|Quitar fotogramas clave|Supprimer les images clés
Split the video first. Transitions go between two scenes.|Teile zuerst das Video. Übergänge liegen zwischen zwei Szenen.|Divide primero el vídeo. Las transiciones van entre dos escenas.|Coupe d’abord la vidéo. Les transitions vont entre deux scènes.
Select a video first.|Wähle zuerst ein Video.|Elige primero un vídeo.|Choisis d’abord une vidéo.
This piece is too short.|Dieses Stück ist zu kurz.|Este trozo es demasiado corto.|Ce morceau est trop court.
✂ Split|✂ Teilen|✂ Dividir|✂ Couper
⇤ Trim|⇤ Kürzen|⇤ Recortar|⇤ Rogner
Trim ⇥|Kürzen ⇥|Recortar ⇥|Rogner ⇥
◆ Keyframe|◆ Keyframe|◆ Clave|◆ Clé
Keyframe|Keyframe|Fotograma clave|Image clé
Linked|Verbunden|Enlazado|Lié
Zoom in the frame|Zoom im Rahmen|Zoom en el cuadro|Zoom dans le cadre
Picture left / right|Bild links / rechts|Imagen izquierda / derecha|Image gauche / droite
Picture up / down|Bild hoch / runter|Imagen arriba / abajo|Image haut / bas
100% shows the whole video. A layout that fills its frame zooms in further.|100 % zeigt das ganze Video. Ein Layout, das seinen Rahmen füllt, zoomt weiter hinein.|100 % muestra el vídeo entero. Un diseño que llena su cuadro acerca más.|100 % montre toute la vidéo. Une disposition qui remplit son cadre zoome davantage.
From the left|Von links|Desde la izquierda|Depuis la gauche
From the top|Von oben|Desde arriba|Depuis le haut
Whole picture|Ganzes Bild|Imagen completa|Image entière
Magnifier|Lupe|Lupa|Loupe
Preview larger|Vorschau größer|Vista previa más grande|Aperçu plus grand
Preview smaller|Vorschau kleiner|Vista previa más pequeña|Aperçu plus petit
Preview larger (mouse wheel). The video stays the same|Vorschau größer (Mausrad). Das Video bleibt gleich|Vista previa más grande (rueda del ratón). El vídeo no cambia|Aperçu plus grand (molette). La vidéo ne change pas
Move the view|Ausschnitt verschieben|Mover la vista|Déplacer la vue
Move the view by dragging. Off: move videos, logos and texts|Ausschnitt durch Ziehen verschieben. Aus: Videos, Logos und Texte verschieben|Mover la vista arrastrando. Desactivado: mover vídeos, logos y textos|Déplacer la vue en glissant. Désactivé : déplacer vidéos, logos et textes
Wheel|Mausrad|Rueda|Molette
Magnify the preview; the video stays the same|Vorschau vergrößern, das Video bleibt gleich|Ampliar la vista previa; el vídeo no cambia|Agrandir l’aperçu, la vidéo ne change pas
Position and size|Position und Größe|Posición y tamaño|Position et taille
Size|Größe|Tamaño|Taille
Left / right|Links / rechts|Izquierda / derecha|Gauche / droite
Up / down|Hoch / runter|Arriba / abajo|Haut / bas
‹ Key|‹ Key|‹ Clave|‹ Clé
Key ›|Key ›|Clave ›|Clé ›
Slide sound|Ton verschieben|Desplazar sonido|Décaler le son
Tracks are linked: cuts apply to all videos.|Spuren verbunden: Schnitte gelten für alle Videos.|Pistas enlazadas: los cortes afectan a todos.|Pistes liées : les coupes touchent toutes les vidéos.
Tracks are free: edits apply to the selected video only.|Spuren frei: Schnitte gelten nur für das gewählte Video.|Pistas libres: solo afecta al vídeo elegido.|Pistes libres : seule la vidéo choisie change.
Move the playhead inside a scene to split it.|Setz den Zeiger in eine Szene, um sie zu teilen.|Pon el cursor dentro de una escena.|Place le curseur dans une scène.
Split the video first, then delete a scene.|Teile zuerst das Video, dann lösch eine Szene.|Divide primero, luego borra una escena.|Coupe d’abord, puis supprime une scène.
Split at the playhead|Am Zeiger teilen|Dividir en el cursor|Couper au curseur
Cut away what is before or after the playhead|Alles vor oder nach dem Zeiger wegschneiden|Cortar lo anterior o posterior|Couper avant ou après le curseur
Delete the selected scene|Gewählte Szene löschen|Borrar la escena|Supprimer la scène
Set or remove a keyframe|Keyframe setzen oder entfernen|Poner o quitar clave|Ajouter ou enlever une clé
Loading your video|Dein Video wird geladen|Cargando tu vídeo|Chargement de ta vidéo
Loading your videos|Deine Videos werden geladen|Cargando tus vídeos|Chargement de tes vidéos
Waiting for your videos|Warte auf deine Videos|Esperando tus vídeos|En attente de tes vidéos
Your phone is getting them ready. Large videos can take a few minutes.|Dein Handy bereitet sie vor. Große Videos können ein paar Minuten dauern.|Tu teléfono los está preparando. Los vídeos grandes pueden tardar unos minutos.|Ton téléphone les prépare. Les grosses vidéos peuvent prendre quelques minutes.
Drop your files here|Dateien hier ablegen|Suelta tus archivos aquí|Dépose tes fichiers ici
Zoom the timeline, or the video under the pointer in the preview|Zeitleiste zoomen, oder in der Vorschau das Video unter der Maus|Ampliar la línea de tiempo o, en la vista previa, el vídeo bajo el puntero|Zoomer sur la timeline, ou dans l’aperçu sur la vidéo sous le pointeur
Tools|Werkzeuge|Herramientas|Outils
Reading the files…|Dateien werden gelesen…|Leyendo los archivos…|Lecture des fichiers…
Comparing…|Wird verglichen…|Comparando…|Comparaison…
Fits|Passt|Encaja|Correspond
Not sure|Unsicher|No seguro|Incertain
Does not fit|Passt nicht|No encaja|Ne correspond pas
Not needed|Nicht nötig|No hace falta|Pas nécessaire
Not checked|Nicht geprüft|Sin comprobar|Non vérifié
Cancel|Abbrechen|Cancelar|Annuler
Close|Schließen|Cerrar|Fermer
Done|Fertig|Listo|Terminé
New project|Neues Projekt|Proyecto nuevo|Nouveau projet
Open…|Öffnen…|Abrir…|Ouvrir…
Save as…|Speichern unter…|Guardar como…|Enregistrer sous…
Rename…|Umbenennen…|Renombrar…|Renommer…
Presets|Vorlagen|Plantillas|Préréglages
Preset: {}|Vorlage: {}|Plantilla: {}|Préréglage : {}
Big + small|Groß + klein|Grande + pequeño|Grand + petit
Picture in picture|Bild im Bild|Imagen en imagen|Image dans l’image
Split screen|Geteilter Bildschirm|Pantalla dividida|Écran partagé
Blurred background|Unscharfer Hintergrund|Fondo desenfocado|Arrière-plan flou
Blurred background ▾|Unscharfer Hintergrund ▾|Fondo desenfocado ▾|Arrière-plan flou ▾
Full screen + short cuts|Vollbild + kurze Schnitte|Pantalla completa + cortes|Plein écran + coupes
+ short cuts to the other videos|+ kurze Schnitte zu den anderen Videos|+ cortes a los otros vídeos|+ coupes vers les autres vidéos
Big + small ▾|Groß + klein ▾|Grande + pequeño ▾|Grand + petit ▾
Picture in picture ▾|Bild im Bild ▾|Imagen en imagen ▾|Image dans l’image ▾
Split screen ▾|Geteilter Bildschirm ▾|Pantalla dividida ▾|Écran partagé ▾
Full screen + short cuts ▾|Vollbild + kurze Schnitte ▾|Pantalla completa + cortes ▾|Plein écran + coupes ▾
Action cam|Action-Cam|Action cam|Action cam
Handcam|Handcam|Handcam|Handcam
DVR (goggles)|DVR (Brille)|DVR (gafas)|DVR (lunettes)
Other|Andere|Otro|Autre
Main video|Hauptvideo|Vídeo principal|Vidéo principale
Fill frame|Bild füllen|Llenar cuadro|Remplir le cadre
Sound|Ton|Sonido|Son
Volume|Lautstärke|Volumen|Volume
Mute|Stumm|Silenciar|Muet
Mute (no sound)|Stumm (kein Ton)|Silenciar (sin sonido)|Muet (pas de son)
Fade in|Einblenden|Aparecer|Fondu d’entrée
Fade out|Ausblenden|Desaparecer|Fondu de sortie
Timing|Zeit|Tiempo|Temps
Start|Anfang|Inicio|Début
End|Ende|Fin|Fin
Position|Position|Posición|Position
Fine-tune|Feinjustierung|Ajuste fino|Réglage fin
−1 frame|−1 Bild|−1 fotograma|−1 image
+1 frame|+1 Bild|+1 fotograma|+1 image
Reset|Zurücksetzen|Restablecer|Réinitialiser
Colors|Farben|Colores|Couleurs
Brightness|Helligkeit|Brillo|Luminosité
Contrast|Kontrast|Contraste|Contraste
Saturation|Sättigung|Saturación|Saturation
Temperature|Temperatur|Temperatura|Température
Reset colors|Farben zurücksetzen|Restablecer colores|Réinitialiser les couleurs
Remove video|Video entfernen|Quitar vídeo|Retirer la vidéo
Camera type|Kameraart|Tipo de cámara|Type de caméra
Sync by clicking the sticks|Über Knüppel-Klicks syncen|Sincronizar marcando los sticks|Synchroniser en cliquant les sticks
Use best guess|Beste Schätzung nehmen|Usar mejor estimación|Utiliser la meilleure estimation
One video needs no syncing.|Ein einzelnes Video muss nicht gesynct werden.|Un solo vídeo no necesita sincronización.|Une seule vidéo n’a pas besoin d’être synchronisée.
Not synced yet. Press Sync videos.|Noch nicht gesynct. „Videos syncen“ drücken.|Aún sin sincronizar. Pulsa Sincronizar.|Pas encore synchronisé. Clique sur Synchroniser.
Main video. The others follow this one.|Hauptvideo. Die anderen richten sich danach.|Vídeo principal. Los demás lo siguen.|Vidéo principale. Les autres la suivent.
Moved by hand.|Von Hand verschoben.|Movido a mano.|Déplacé à la main.
Synced to {} by {}.|Mit {} gesynct ({}).|Sincronizado con {} ({}).|Synchronisé avec {} ({}).
Synced to {} by {}. Its clock is {}% off; corrected.|Mit {} gesynct ({}). Uhr {} % falsch, ausgeglichen.|Sincronizado con {} ({}). Reloj desviado {} %, corregido.|Synchronisé avec {} ({}). Horloge décalée de {} %, corrigée.
Synced to {} by {}. A jump in the clock was repaired.|Mit {} gesynct ({}). Sprung in der Uhr repariert.|Sincronizado con {} ({}). Salto en el reloj reparado.|Synchronisé avec {} ({}). Saut d’horloge réparé.
Lined up with {} by the take-off. Please check it in the preview.|Nach dem Abheben an {} ausgerichtet. Bitte Vorschau prüfen.|Alineado con {} por el despegue. Revisa la vista previa.|Aligné sur {} d’après le décollage. Vérifie l’aperçu.
Synced to {} by stick movements. Please check the preview.|Mit {} über die Knüppel gesynct. Bitte Vorschau prüfen.|Sincronizado con {} por los sticks. Revisa la vista previa.|Synchronisé avec {} grâce aux sticks. Vérifie l’aperçu.
sound|Ton|sonido|son
picture|Bild|imagen|image
picture and sound|Bild und Ton|imagen y sonido|image et son
Matched to {}, but another recording disagrees. Check it in the preview.|Passt zu {}, aber eine andere Aufnahme widerspricht. Bitte Vorschau prüfen.|Coincide con {}, pero otra grabación no. Revisa la vista previa.|Correspond à {}, mais une autre vidéo contredit. Vérifie l’aperçu.
Perhaps not the same flight as {}. The most likely place is used. If it does not fit, try the next suggestion.|Vielleicht nicht derselbe Flug wie {}. Die wahrscheinlichste Stelle ist eingestellt. Passt sie nicht, nimm den nächsten Vorschlag.|Quizá no sea el mismo vuelo que {}. Se usa el lugar más probable. Si no encaja, prueba la siguiente sugerencia.|Peut-être pas le même vol que {}. L’endroit le plus probable est utilisé. S’il ne convient pas, essaie la suggestion suivante.
Not sure: this is the most likely place next to {}. If it does not fit, try the next suggestion.|Nicht sicher: Das ist die wahrscheinlichste Stelle zu {}. Passt sie nicht, nimm den nächsten Vorschlag.|No es seguro: este es el lugar más probable junto a {}. Si no encaja, prueba la siguiente sugerencia.|Pas sûr : c’est l’endroit le plus probable par rapport à {}. S’il ne convient pas, essaie la suggestion suivante.
Synced to {}, whose own place is only a guess.|Mit {} gesynct, dessen eigene Stelle nur geschätzt ist.|Sincronizado con {}, cuyo lugar es solo una estimación.|Synchronisé avec {}, dont la place n’est qu’une estimation.
Next suggestion ({} of {})|Nächster Vorschlag ({} von {})|Siguiente sugerencia ({} de {})|Suggestion suivante ({} sur {})
Moves the video to the next place where sound or movement could fit.|Schiebt das Video zur nächsten Stelle, an der Ton oder Bewegung passen könnten.|Mueve el vídeo al siguiente lugar donde el sonido o el movimiento podrían encajar.|Déplace la vidéo au prochain endroit où le son ou le mouvement pourraient correspondre.
{} could not be read for syncing. It is placed by the recording time. Please move it by hand.|{} konnte zum Syncen nicht gelesen werden. Es liegt nach der Aufnahmezeit. Bitte schieb es von Hand zurecht.|{} no se pudo leer para sincronizar. Está colocado según la hora de grabación. Muévelo a mano.|{} n’a pas pu être lu pour la synchronisation. Elle est placée selon l’heure d’enregistrement. Déplace-la à la main.
{} could not be read for syncing. Both videos start together. Please move it by hand.|{} konnte zum Syncen nicht gelesen werden. Beide Videos starten gemeinsam. Bitte schieb es von Hand zurecht.|{} no se pudo leer para sincronizar. Ambos vídeos empiezan juntos. Muévelo a mano.|{} n’a pas pu être lu pour la synchronisation. Les deux vidéos commencent ensemble. Déplace-la à la main.
This video has neither sound nor movement. It is placed by the recording time. Please move it by hand.|Dieses Video hat weder Ton noch Bewegung. Es liegt nach der Aufnahmezeit. Bitte schieb es von Hand zurecht.|Este vídeo no tiene ni sonido ni movimiento. Está colocado según la hora de grabación. Muévelo a mano.|Cette vidéo n’a ni son ni mouvement. Elle est placée selon l’heure d’enregistrement. Déplace-la à la main.
This video has neither sound nor movement. Both videos start together. Please move it by hand.|Dieses Video hat weder Ton noch Bewegung. Beide Videos starten gemeinsam. Bitte schieb es von Hand zurecht.|Este vídeo no tiene ni sonido ni movimiento. Ambos vídeos empiezan juntos. Muévelo a mano.|Cette vidéo n’a ni son ni mouvement. Les deux vidéos commencent ensemble. Déplace-la à la main.
Please check: {}. See the note on the right.|Bitte prüfen: {}. Hinweis steht rechts.|Revisa: {}. Mira la nota a la derecha.|À vérifier : {}. Voir la note à droite.
File name|Dateiname|Nombre del archivo|Nom du fichier
Update to {}|Auf {} aktualisieren|Actualizar a {}|Mettre à jour vers {}
Best guess used. Please check it in the preview.|Beste Schätzung übernommen. Bitte Vorschau prüfen.|Se usó la mejor estimación. Revisa la vista previa.|Meilleure estimation utilisée. Vérifie l’aperçu.
All videos are in sync. Check the preview, then export.|Alle Videos sind synchron. Vorschau prüfen, dann exportieren.|Todo sincronizado. Revisa y exporta.|Tout est synchronisé. Vérifie, puis exporte.
The videos do not overlap in time, so they are not trimmed.|Die Videos überlappen sich nicht und werden nicht gekürzt.|Los vídeos no se solapan; no se recortan.|Les vidéos ne se chevauchent pas ; pas de découpe.
Add videos first.|Füge zuerst Videos hinzu.|Añade vídeos primero.|Ajoute d’abord des vidéos.
Could not import {}: {}|{} konnte nicht geladen werden: {}|No se pudo cargar {}: {}|Impossible de charger {} : {}
Syncing… please wait|Wird gesynct… bitte warten|Sincronizando… espera|Synchronisation… patiente
Analyzing stick movements… this can take a few minutes.|Knüppel werden ausgewertet… das kann ein paar Minuten dauern.|Analizando los sticks… puede tardar unos minutos.|Analyse des sticks… cela peut prendre quelques minutes.
Stick sync needs a drone video (action cam or DVR).|Dafür brauchst du ein Drohnenvideo (Action-Cam oder DVR).|Necesitas un vídeo del dron (action cam o DVR).|Il faut une vidéo du drone (action cam ou DVR).
Find a frame with both sticks visible, then click the LEFT stick tip.|Such ein Bild mit beiden Knüppeln und klick auf die LINKE Spitze.|Busca una imagen con ambos sticks y haz clic en la punta IZQUIERDA.|Trouve une image avec les deux sticks, puis clique la pointe GAUCHE.
Click the LEFT stick tip.|Klick auf die LINKE Knüppelspitze.|Haz clic en la punta IZQUIERDA.|Clique la pointe GAUCHE.
Now click the RIGHT stick tip.|Jetzt auf die RECHTE Knüppelspitze.|Ahora la punta DERECHA.|Maintenant la pointe DROITE.
Exporting {}%|Export {} %|Exportando {} %|Export {} %
Preparing logos {}%|Logos werden vorbereitet {} %|Preparando logos {} %|Préparation des logos {} %
Saved: {}|Gespeichert: {}|Guardado: {}|Enregistré : {}
Export cancelled.|Export abgebrochen.|Exportación cancelada.|Export annulé.
Your video is ready|Dein Video ist fertig|Tu vídeo está listo|Ta vidéo est prête
Show in folder|Im Ordner zeigen|Mostrar en carpeta|Afficher dans le dossier
Nothing to undo.|Nichts rückgängig zu machen.|Nada que deshacer.|Rien à annuler.
Nothing to redo.|Nichts zu wiederholen.|Nada que rehacer.|Rien à rétablir.
Undone.|Rückgängig gemacht.|Deshecho.|Annulé.
Redone.|Wiederholt.|Rehecho.|Rétabli.
Project opened.|Projekt geöffnet.|Proyecto abierto.|Projet ouvert.
Project saved: {}|Projekt gespeichert: {}|Proyecto guardado: {}|Projet enregistré : {}
{} video file(s) of this project were not found. Changes are not saved automatically; use Save as.|{} Videodatei(en) dieses Projekts fehlen. Änderungen werden nicht automatisch gespeichert, nutze „Speichern unter“.|Faltan {} archivo(s). Los cambios no se guardan solos; usa Guardar como.|{} fichier(s) introuvable(s). Les modifications ne sont pas enregistrées automatiquement ; utilise Enregistrer sous.
Move the playhead inside the selected video, then press M.|Setz die Abspielmarke ins gewählte Video und drück M.|Pon el cursor dentro del vídeo elegido y pulsa M.|Place le curseur dans la vidéo choisie, puis M.
Move the playhead inside the selected video.|Setz die Abspielmarke ins gewählte Video.|Pon el cursor dentro del vídeo elegido.|Place le curseur dans la vidéo choisie.
This is the only piece. Use Remove to take the video out.|Das ist das einzige Stück. Nutze „Video entfernen“.|Es el único trozo. Usa Quitar vídeo.|C’est le seul morceau. Utilise Retirer la vidéo.
Drag to sync the sound by hand. Double-click resets it.|Ziehen verschiebt den Ton. Doppelklick setzt zurück.|Arrastra para mover el sonido. Doble clic restablece.|Glisse pour décaler le son. Double-clic pour réinitialiser.
Drag to make this piece longer or shorter.|Ziehen macht das Stück länger oder kürzer.|Arrastra para alargar o acortar.|Glisse pour allonger ou raccourcir.
You can minimize this. It keeps running in the background, and if your phone pauses it, it continues when you come back.|Du kannst das minimieren. Es läuft im Hintergrund weiter, und falls dein Handy es pausiert, geht es weiter, sobald du zurückkommst.|Puedes minimizarlo. Sigue funcionando en segundo plano y, si tu teléfono lo pausa, continúa cuando vuelvas.|Tu peux réduire la fenêtre. Le travail continue en arrière-plan et, si ton téléphone le met en pause, il reprend à ton retour.
Want it faster?|Soll es schneller gehen?|¿Lo quieres más rápido?|Tu veux aller plus vite ?
Download the live version on GitHub|Lade die Live-Version auf GitHub herunter|Descarga la versión en vivo en GitHub|Télécharge la version live sur GitHub
You have version {}. Version {} is ready.|Du hast Version {}. Version {} ist bereit.|Tienes la versión {}. La versión {} está lista.|Tu as la version {}. La version {} est prête.
Downloading the update|Update wird geladen|Descargando la actualización|Téléchargement de la mise à jour
{} of {} MB|{} von {} MB|{} de {} MB|{} sur {} Mo
Connecting…|Verbinde…|Conectando…|Connexion…
Installing the update|Update wird installiert|Instalando la actualización|Installation de la mise à jour
Quad Sync closes now and opens again by itself.|Quad Sync schließt sich jetzt und öffnet sich von selbst wieder.|Quad Sync se cierra ahora y se vuelve a abrir solo.|Quad Sync se ferme maintenant et se rouvre tout seul.
Download opened in your browser|Download im Browser geöffnet|Descarga abierta en el navegador|Téléchargement ouvert dans le navigateur
When it is finished, open the file to install the update.|Öffne die Datei, wenn sie fertig geladen ist, um das Update zu installieren.|Cuando termine, abre el archivo para instalar la actualización.|Une fois terminé, ouvre le fichier pour installer la mise à jour.
Updated to version {}.|Auf Version {} aktualisiert.|Actualizado a la versión {}.|Mis à jour vers la version {}.
Try again|Erneut versuchen|Intentar de nuevo|Réessayer
Looking for updates…|Suche nach Updates…|Buscando actualizaciones…|Recherche de mises à jour…
You have the newest version|Du bist auf dem neuesten Stand|Tienes la versión más reciente|Vous avez la dernière version
Version {} is available|Version {} ist verfügbar|La versión {} está disponible|La version {} est disponible
Update available|Update verfügbar|Actualización disponible|Mise à jour disponible
Update now|Jetzt aktualisieren|Actualizar ahora|Mettre à jour
Later|Später|Más tarde|Plus tard
The update could not be loaded.|Das Update konnte nicht geladen werden.|No se pudo descargar la actualización.|Impossible de télécharger la mise à jour.
Images|Bilder|Imágenes|Images
Image|Bild|Imagen|Image
All images|Alle Bilder|Todas las imágenes|Toutes les images
Add images|Bilder hinzufügen|Añadir imágenes|Ajouter des images
Add images…|Bilder hinzufügen…|Añadir imágenes…|Ajouter des images…
Add logos…|Logos hinzufügen…|Añadir logos…|Ajouter des logos…
Add image…|Bild hinzufügen…|Añadir imagen…|Ajouter une image…
Open image folder|Bilderordner öffnen|Abrir carpeta de imágenes|Ouvrir le dossier d’images
Photos and pictures to lay over your video: PNG, JPG, WebP or SVG.|Fotos und Bilder, die über deinem Video liegen: PNG, JPG, WebP oder SVG.|Fotos e imágenes para poner sobre tu vídeo: PNG, JPG, WebP o SVG.|Photos et images à poser sur ta vidéo : PNG, JPG, WebP ou SVG.
No images in this folder.|Keine Bilder in diesem Ordner.|No hay imágenes en esta carpeta.|Aucune image dans ce dossier.
Import an image, or drop JPG files onto the window.|Importiere ein Bild oder ziehe JPG-Dateien ins Fenster.|Importa una imagen o arrastra archivos JPG a la ventana.|Importe une image ou dépose des fichiers JPG dans la fenêtre.
Files you put into this folder appear here|Dateien in diesem Ordner erscheinen hier|Los archivos de esta carpeta aparecen aquí|Les fichiers de ce dossier apparaissent ici
Images move to Unsorted|Bilder kommen nach „Unsortiert“|Las imágenes pasan a «Sin ordenar»|Les images passent dans « Non triés »
Imported {} image(s).|{} Bild(er) importiert.|{} imagen(es) importada(s).|{} image(s) importée(s).
Restore image shape|Bildform wiederherstellen|Restaurar forma de la imagen|Rétablir la forme de l’image
Texts, logos and images appear here|Texte, Logos und Bilder erscheinen hier|Aquí aparecen textos, logos e imágenes|Les textes, logos et images apparaissent ici
Text, logo and image|Text, Logo und Bild|Texto, logo e imagen|Texte, logo et image
Remove|Entfernen|Quitar|Retirer
+ Logo|+ Logo|+ Logo|+ Logo
+ Image|+ Bild|+ Imagen|+ Image
+ Text|+ Text|+ Texto|+ Texte
Cleanup does not run on Macs with an Intel chip.|Cleanup läuft nicht auf Macs mit Intel-Chip.|La limpieza no funciona en Mac con chip Intel.|Le nettoyage ne fonctionne pas sur les Mac à puce Intel.
Download from GitHub|Von GitHub herunterladen|Descargar de GitHub|Télécharger depuis GitHub
The app for Windows, macOS, Linux and Android|Die App für Windows, macOS, Linux und Android|La app para Windows, macOS, Linux y Android|L’app pour Windows, macOS, Linux et Android
Same as device|Wie das Gerät|Igual que el dispositivo|Comme l’appareil
Appearance|Aussehen|Apariencia|Apparence
Theme|Design|Tema|Thème
Dark|Dunkel|Oscuro|Sombre
Light|Hell|Claro|Clair
Language|Sprache|Idioma|Langue
Text and button size|Größe von Text und Knöpfen|Tamaño de texto y botones|Taille du texte et des boutons
Small|Klein|Pequeño|Petit
Normal|Normal|Normal|Normal
Large|Groß|Grande|Grand
Very large|Sehr groß|Muy grande|Très grand
Help icons|Hilfe-Symbole|Iconos de ayuda|Icônes d’aide
Small “i” with an explanation next to settings|Kleines „i“ mit Erklärung neben Einstellungen|Una “i” pequeña con explicación|Un petit « i » avec une explication
New videos|Neue Videos|Vídeos nuevos|Nouvelles vidéos
Start with format|Format beim Start|Formato inicial|Format de départ
Start with layout|Anordnung beim Start|Diseño inicial|Disposition de départ
Sync automatically|Automatisch syncen|Sincronizar automáticamente|Synchroniser automatiquement
Starts as soon as you add two or more videos|Startet, sobald du zwei oder mehr Videos hinzufügst|Empieza al añadir dos o más vídeos|Démarre dès que tu ajoutes deux vidéos ou plus
Keyboard shortcuts|Tastenkürzel|Atajos de teclado|Raccourcis clavier
Play or pause|Abspielen oder Pause|Reproducir o pausar|Lire ou mettre en pause
One frame back or forward|Ein Bild zurück oder vor|Un fotograma atrás o adelante|Une image en arrière ou en avant
One second back or forward|Eine Sekunde zurück oder vor|Un segundo atrás o adelante|Une seconde en arrière ou en avant
Go to start or end|Zum Anfang oder Ende|Ir al inicio o al final|Aller au début ou à la fin
Cut the selected video|Gewähltes Video schneiden|Cortar el vídeo elegido|Couper la vidéo choisie
Set start or end of the selected video|Anfang oder Ende des gewählten Videos setzen|Fijar inicio o fin del vídeo elegido|Définir début ou fin de la vidéo choisie
Delete the selected piece|Gewähltes Stück löschen|Borrar el trozo elegido|Supprimer le morceau choisi
Undo or redo|Rückgängig oder wiederholen|Deshacer o rehacer|Annuler ou rétablir
Save or open a project|Projekt speichern oder öffnen|Guardar o abrir un proyecto|Enregistrer ou ouvrir un projet
Reset settings|Einstellungen zurücksetzen|Restablecer ajustes|Réinitialiser les réglages
Style|Stil|Estilo|Style
Camera|Kamera|Cámara|Caméra
Place|Ort|Lugar|Lieu
Automatic|Automatisch|Automático|Automatique
Wind|Wind|Viento|Vent
All logos|Alle Logos|Todos los logos|Tous les logos
Unsorted|Ohne Ordner|Sin carpeta|Non classés
New folder|Neuer Ordner|Nueva carpeta|Nouveau dossier
Remove folder|Ordner entfernen|Quitar carpeta|Retirer le dossier
Add logos|Logos hinzufügen|Añadir logos|Ajouter des logos
Open logo folder|Logo-Ordner öffnen|Abrir carpeta de logos|Ouvrir le dossier des logos
PNG or SVG with a transparent background looks best.|PNG oder SVG mit durchsichtigem Hintergrund sieht am besten aus.|Mejor PNG o SVG con fondo transparente.|Un PNG ou SVG à fond transparent rend le mieux.
Import a logo, or drop PNG, SVG or WebP files onto the window.|Füge ein Logo hinzu oder zieh PNG, SVG oder WebP ins Fenster.|Añade un logo o arrastra PNG, SVG o WebP.|Ajoute un logo ou dépose un PNG, SVG ou WebP.
No logos in this folder.|Keine Logos in diesem Ordner.|No hay logos en esta carpeta.|Aucun logo dans ce dossier.
Logos: drag a logo here|Logos: Logo hierher ziehen|Logos: arrastra uno aquí|Logos : dépose un logo ici
Add to video|Ins Video einfügen|Añadir al vídeo|Ajouter à la vidéo
Rename|Umbenennen|Renombrar|Renommer
Delete|Löschen|Eliminar|Supprimer
Really delete?|Wirklich löschen?|¿Eliminar?|Vraiment supprimer ?
Duplicate|Duplizieren|Duplicar|Dupliquer
Back to videos|Zurück zu den Videos|Volver a los vídeos|Retour aux vidéos
General|Allgemein|General|Général
Name|Name|Nombre|Nom
Visible|Sichtbar|Visible|Visible
Size & position|Größe & Position|Tamaño y posición|Taille et position
Width|Breite|Ancho|Largeur
Height|Höhe|Alto|Hauteur
Keep aspect ratio|Seitenverhältnis behalten|Mantener proporción|Garder les proportions
Restore logo shape|Originalform herstellen|Restaurar forma|Rétablir la forme
Scale|Größe|Escala|Échelle
Rotation|Drehung|Rotación|Rotation
Align|Ausrichten|Alinear|Aligner
Left|Links|Izquierda|Gauche
Center|Mitte|Centro|Centre
Right|Rechts|Derecha|Droite
Top|Oben|Arriba|Haut
Middle|Mitte|Medio|Milieu
Bottom|Unten|Abajo|Bas
Corners and center|Ecken und Mitte|Esquinas y centro|Coins et centre
Top left|Oben links|Arriba izquierda|Haut gauche
Top right|Oben rechts|Arriba derecha|Haut droite
Bottom left|Unten links|Abajo izquierda|Bas gauche
Bottom right|Unten rechts|Abajo derecha|Bas droite
Keep distance to the edge|Abstand zum Rand halten|Mantener distancia al borde|Garder une marge
Show edge guides|Randlinien zeigen|Mostrar guías|Afficher les repères
Snap to edges (Alt: off)|An Kanten einrasten (Alt: aus)|Ajustar a bordes (Alt: no)|Aimanter aux bords (Alt : non)
Snap to grid|Am Raster einrasten|Ajustar a cuadrícula|Aimanter à la grille
Grid size|Rastergröße|Tamaño de cuadrícula|Taille de grille
Opacity|Deckkraft|Opacidad|Opacité
Animation in|Animation am Anfang|Animación de entrada|Animation d’entrée
Animation out|Animation am Ende|Animación de salida|Animation de sortie
Preview animation in|Anfang ansehen|Ver entrada|Voir l’entrée
Preview animation out|Ende ansehen|Ver salida|Voir la sortie
Type|Art|Tipo|Type
Duration|Dauer|Duración|Durée
Delay|Verzögerung|Retraso|Délai
End early|Früher enden|Terminar antes|Finir plus tôt
Speed curve|Tempoverlauf|Curva de velocidad|Courbe de vitesse
Visible for the whole video|Im ganzen Video sichtbar|Visible todo el vídeo|Visible toute la vidéo
Visible for|Sichtbar für|Visible durante|Visible pendant
Start at current time|Ab jetzt zeigen|Empezar en este momento|Commencer maintenant
Move to free spot|An freie Stelle setzen|Mover a sitio libre|Placer à un endroit libre
This logo has no transparent background.|Dieses Logo hat keinen durchsichtigen Hintergrund.|Este logo no tiene fondo transparente.|Ce logo n’a pas de fond transparent.
Save layout, look, sound and export settings under a name.|Speichert Anordnung, Aussehen, Ton und Export unter einem Namen.|Guarda diseño, aspecto, sonido y exportación con un nombre.|Enregistre disposition, rendu, son et export sous un nom.
New preset|Neue Vorlage|Nueva plantilla|Nouveau préréglage
Preset name|Name der Vorlage|Nombre de la plantilla|Nom du préréglage
Use when the app starts|Beim Start verwenden|Usar al iniciar|Utiliser au démarrage
Sync after adding videos|Nach dem Hinzufügen syncen|Sincronizar al añadir|Synchroniser après l’ajout
Save current settings|Aktuelle Einstellungen speichern|Guardar ajustes actuales|Enregistrer les réglages actuels
Load|Laden|Cargar|Charger
Which video is which?|Welches Video ist was?|¿Qué vídeo es cuál?|Quelle vidéo est laquelle ?
Sync now|Jetzt syncen|Sincronizar ahora|Synchroniser
Save your settings under a name and load them again.|Einstellungen unter einem Namen speichern und wieder laden.|Guarda tus ajustes con un nombre y cárgalos.|Enregistre tes réglages sous un nom et recharge-les.
Lines up all videos and cuts them to the same length.|Richtet alle Videos aus und schneidet sie gleich lang.|Alinea los vídeos y los iguala en duración.|Aligne les vidéos et les coupe à la même durée.
How the videos are arranged.|Wie die Videos angeordnet sind.|Cómo se colocan los vídeos.|Comment les vidéos sont placées.
Which camera recorded this video.|Welche Kamera das Video aufgenommen hat.|Qué cámara grabó este vídeo.|Quelle caméra a filmé cette vidéo.
The other videos follow this one.|Die anderen Videos richten sich danach.|Los demás vídeos lo siguen.|Les autres vidéos suivent celle-ci.
Fills the box and cuts off the edges.|Füllt den Bereich, Ränder werden abgeschnitten.|Llena el cuadro y recorta los bordes.|Remplit le cadre et coupe les bords.
Cuts away the beginning.|Schneidet den Anfang weg.|Recorta el principio.|Coupe le début.
Where this video ends.|Wo dieses Video endet.|Dónde termina el vídeo.|Où la vidéo se termine.
Moves the video earlier or later. Sync sets this for you.|Schiebt das Video früher oder später. Der Sync stellt das ein.|Adelanta o retrasa el vídeo. La sincronización lo ajusta.|Avance ou retarde la vidéo. La synchro s’en charge.
Small correction after syncing, up to 2 seconds.|Kleine Korrektur nach dem Sync, bis 2 Sekunden.|Pequeña corrección, hasta 2 segundos.|Petite correction, jusqu’à 2 secondes.
Tint|Farbton|Tinte|Teinte
Soften highlights|Lichter abmildern|Suavizar luces|Adoucir les hautes lumières
Takes back overexposed places.|Nimmt überbelichtete Stellen zurück.|Reduce las zonas sobreexpuestas.|Atténue les zones surexposées.
Midtones|Mitteltöne|Medios tonos|Tons moyens
Punch|Kraft|Fuerza|Punch
Left is greener, right is pinker.|Links grüner, rechts rosa.|Izquierda más verde, derecha más rosa.|À gauche plus vert, à droite plus rose.
Darkens or brightens the middle; black and white stay.|Macht die Mitte dunkler oder heller, Schwarz und Weiß bleiben.|Oscurece o aclara los tonos medios; el negro y el blanco se quedan.|Assombrit ou éclaircit les tons moyens ; le noir et le blanc restent.
Deeper shadows, brighter lights and stronger colors.|Tiefere Schatten, hellere Lichter und kräftigere Farben.|Sombras más profundas, luces más claras y colores más fuertes.|Ombres plus profondes, lumières plus claires et couleurs plus fortes.
Left is colder (blue), right is warmer (orange).|Links kälter (blau), rechts wärmer (orange).|Izquierda más frío, derecha más cálido.|À gauche plus froid, à droite plus chaud.
Click both stick tips once. Useful if the automatic sync fails.|Einmal beide Knüppelspitzen anklicken. Hilft, wenn der Sync nicht klappt.|Marca ambas puntas. Útil si falla la sincronización.|Clique les deux pointes. Utile si la synchro échoue.
Applies the uncertain sync result.|Übernimmt das unsichere Sync-Ergebnis.|Aplica el resultado dudoso.|Applique le résultat incertain.
Choose a name different from your source videos.|Wähle einen anderen Namen als deine Originalvideos.|Elige un nombre distinto al original.|Choisis un autre nom que tes vidéos d’origine.
Start menu|Startmenü|Menú de inicio|Menu de démarrage
Start from scratch|Leer anfangen|Empezar de cero|Commencer à zéro
Open file|Datei öffnen|Abrir archivo|Ouvrir un fichier
Open a saved .quadsync file|Gespeicherte .quadsync-Datei öffnen|Abrir un archivo .quadsync|Ouvrir un fichier .quadsync
Your projects|Deine Projekte|Tus proyectos|Tes projets
Your projects appear here. They are saved automatically.|Hier erscheinen deine Projekte. Sie werden automatisch gespeichert.|Aquí aparecen tus proyectos. Se guardan solos.|Tes projets apparaissent ici. Ils sont enregistrés automatiquement.
Back to video|Zurück zum Video|Volver al vídeo|Retour à la vidéo
1 video|1 Video|1 vídeo|1 vidéo
{} videos|{} Videos|{} vídeos|{} vidéos
Remove project|Projekt entfernen|Quitar proyecto|Retirer le projet
Really remove?|Wirklich entfernen?|¿Quitar?|Vraiment retirer ?
Project name|Projektname|Nombre del proyecto|Nom du projet
Show your projects when Quad Sync opens|Deine Projekte beim Öffnen zeigen|Mostrar tus proyectos al abrir|Afficher tes projets à l’ouverture
The project could not be saved: {}|Projekt konnte nicht gespeichert werden: {}|No se pudo guardar el proyecto: {}|Impossible d’enregistrer le projet : {}
This is not a Quad Sync project.|Das ist kein Quad-Sync-Projekt.|No es un proyecto de Quad Sync.|Ce n’est pas un projet Quad Sync.
faint picture and sound|schwaches Bild und Ton|imagen y sonido débiles|image et son faibles
Smooth|Sanft|Suave|Doux
Slow end|Langsames Ende|Final lento|Fin lente
Slow start|Langsamer Anfang|Inicio lento|Début lent
Even|Gleichmäßig|Constante|Régulier
None|Keine|Ninguna|Aucune
Fade|Einblenden|Fundido|Fondu
From left|Von links|Desde la izquierda|Depuis la gauche
From right|Von rechts|Desde la derecha|Depuis la droite
From top|Von oben|Desde arriba|Depuis le haut
From bottom|Von unten|Desde abajo|Depuis le bas
`.trim().split('\n').map(l => l.split('|'));
(() => {
  const order = ['en', 'de', 'es', 'fr'], exact = new Map(WORDS.map(w => [w[0], w]));
  const patterns = WORDS.filter(w => w[0].includes('{}')).map(w => [new RegExp(`^${w[0].split('{}').map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)')}$`), w])
    .sort((a, b) => b[1][0].length - a[1][0].length);
  // Text that is not in the list stays English.
  function tr(text) {
    const n = order.indexOf(Settings.language), t = text.trim();
    if (n < 1 || !t) return text;
    const word = exact.get(t);
    if (word) return text.replace(t, () => word[n]);
    for (const [re, w] of patterns) {
      const m = re.exec(t);
      if (m) { let i = 0; return text.replace(t, () => w[n].replace(/\{\}/g, () => { const v = m[++i]; return exact.get(v)?.[n] ?? v; })); }
    }
    return text;
  }
  window.tr = tr;
  const texts = new WeakMap(), attrs = new WeakMap(), ATTRS = ['title', 'placeholder', 'aria-label', 'data-tip', 'data-note', 'label'];
  function text(node) {
    let r = texts.get(node);
    if (!r || node.data !== r.out) texts.set(node, r = { src: node.data }); // written by the app since last time
    r.out = tr(r.src);
    if (node.data !== r.out) node.data = r.out;
  }
  function attributes(el) {
    for (const a of ATTRS) if (el.hasAttribute(a)) {
      const all = attrs.get(el) || {}, now = el.getAttribute(a); attrs.set(el, all);
      if (!all[a] || now !== all[a].out) all[a] = { src: now };
      all[a].out = tr(all[a].src);
      if (now !== all[a].out) el.setAttribute(a, all[a].out);
    }
  }
  function walk(root) {
    if (root.nodeType === 3) return root.parentElement?.closest('script,style') || text(root);
    if (root.nodeType !== 1 || root.matches('script,style')) return;
    attributes(root);
    const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, n => n.nodeType === 1 && n.matches('script,style') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
    while (it.nextNode()) it.currentNode.nodeType === 3 ? text(it.currentNode) : attributes(it.currentNode);
  }
  window.translatePage = () => walk(document.body);
  new MutationObserver(list => {
    if (Settings.language === 'en') return;
    for (const m of list) m.type === 'childList' ? m.addedNodes.forEach(walk) : m.type === 'attributes' ? attributes(m.target) : text(m.target);
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  translatePage();
})();
