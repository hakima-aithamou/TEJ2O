/* Unit 5 summative test: questions only. The answer key is kept on the server (tej2o_exam_keys)
   and is never sent to the students' browsers. */
export const EXAMEN = {
  id: 'sommative5',
  titre: 'Unité 5 : Les algorithmes',
  duree: 75,
  consignes: [
    'Lis chaque question attentivement. Pour les choix multiples (partie A), choisis une seule réponse. Pour les réponses écrites (partie B), écris une réponse courte et précise.',
    'Dans les algorithmes, ← veut dire « reçoit une valeur ». Les lignes décalées font partie du bloc au-dessus.',
    'Dans la partie D, le pseudocode utilise les mots clés Lire, Afficher, Si, Sinon Si, Sinon, FinSi, Pour, FinPour. En Python : input, int, print, if / elif / else, for et range, avec les deux-points et l’indentation (4 espaces).'
  ],
  parties: [
    { id: 'A', titre: 'Connaissance et compréhension', consigne: 'Choix multiples : choisis une seule réponse.', questions: [
      { n: 1, type: 'qcm', texte: 'Dans un algorithme, une condition permet de :', opts: ['Répéter une action un nombre fixe de fois', 'Exécuter une action seulement si une règle est vraie', 'Arrêter immédiatement l’algorithme', 'Ajouter des couleurs dans un programme'] },
      { n: 2, type: 'qcm', texte: 'Laquelle de ces affirmations sur les variables est correcte ?', opts: ['Une variable peut seulement contenir des nombres', 'Une variable doit recevoir une valeur avant d’être utilisée', 'Une variable change automatiquement de valeur dans une boucle', 'Une variable ne peut pas être utilisée dans une condition'] },
      { n: 3, type: 'qcm', texte: 'Quelle condition vérifie que N est compris entre 10 et 20, 10 et 20 inclus ?', opts: ['N > 10 ET N < 20', 'N >= 10 ET N <= 20', 'N >= 10 OU N <= 20', 'N > 20 ET N < 10'] },
      { n: 4, type: 'qcm', texte: 'Quelle structure permet de tester plusieurs cas l’un après l’autre ?', opts: ['Une boucle Pour', 'Une structure Si… Sinon Si… Sinon', 'Une boucle TantQue', 'Une variable compteur'] },
      { n: 5, type: 'qcm', texte: 'Quelle erreur contient cet algorithme ?', code: 'Afficher("Entrez votre âge :")\nSi age >= 18\n    Afficher("Accès autorisé")\nFinSi', opts: ['Il manque Lire age après la question', 'Il faut remplacer Si par TantQue', 'Le message doit être écrit sans guillemets', 'Un Si doit toujours avoir un Sinon'] },
      { n: 6, type: 'qcm', texte: 'Ce programme Python donne une erreur. Pourquoi ?', code: 'prenom = input("Prénom ? ")\nprint("Bonjour" prenom)', opts: ['input doit être écrit en majuscules', 'prenom doit être écrit entre guillemets', 'Il manque une virgule entre "Bonjour" et prenom', 'Il manque int(...) autour de input'] },
      { n: 7, type: 'qcm', texte: 'Qu’affiche ce programme Python ?', code: 'def double(n):\n    return n * 2\n\nprint(double(4) + 1)', opts: ['8', '10', '9', 'Une erreur'] }
    ] },
    { id: 'B', titre: 'Mise en application', consigne: 'Réponses écrites : lis l’algorithme ou le programme, puis écris ta réponse. Questions 11 et 12 : explique l’erreur et écris la ligne corrigée.', questions: [
      { n: 8, type: 'court', texte: 'N vaut 5. Qu’est-ce qui sera affiché par cet algorithme ?', code: 'N ← 5\nPour i de 1 à N\n    Afficher(i)\nFinPour' },
      { n: 9, type: 'court', texte: 'Qu’affiche ce programme Python ?', code: 'points = 10\npoints = points + 5\nbonus = points * 2\nprint(points, bonus)' },
      { n: 10, type: 'court', texte: 'Qu’affiche cet algorithme ? Explique ta réponse.', code: 'N ← 0\nAfficher("Entrez un nombre entre 1 et 3")\nTantQue N < 1 ET N > 3\n    Afficher("Le nombre n’est pas entre 1 et 3")\n    Lire N\nFinTantQue' },
      { n: 11, type: 'court', texte: 'C’est quoi l’erreur dans ce code ? Explique-la, puis réécris l’algorithme corrigé.', code: 'Si X > 10\n    Afficher("Grand nombre")\n    Lire X\nFinSi' },
      { n: 12, type: 'court', texte: 'Trouve l’erreur dans cet algorithme. Explique-la, puis réécris la ligne corrigée.', code: 'Lire note\nSi note >= 90\n    Afficher("Excellent")\nSinon note >= 75\n    Afficher("Bien")\nSinon\n    Afficher("Faible")\nFinSi' },
      { n: 13, type: 'court', texte: 'Qu’affiche ce programme Python ?', code: 'age = 14\ntaille = 150\nprint(age >= 12 and taille >= 140)' }
    ] },
    { id: 'C', titre: 'Habiletés de la pensée', consigne: 'Les étapes sont mélangées. Pour chaque rang, choisis la lettre de l’étape, de la première à la dernière.', questions: [
      { n: 14, type: 'ordre', texte: 'Algorithme qui lit deux nombres A et B et affiche le plus grand.', etapes: ['Afficher("B est le plus grand")', 'Si A > B', 'FinSi', 'Lire A et B', 'Sinon', 'Afficher("A est le plus grand")'] },
      { n: 15, type: 'ordre', texte: 'Algorithme qui lit N nombres et compte combien sont plus grands que 50.', etapes: ['FinPour', 'Si X > 50', 'Lire N', 'Afficher(compteur)', 'compteur ← compteur + 1', 'Pour i de 1 à N', 'FinSi', 'compteur ← 0', 'Lire X'] }
    ] },
    { id: 'D', titre: 'Écrire des algorithmes et des programmes', consigne: 'Pseudocode et Python. Indente les lignes qui sont dans un bloc (Si, Pour, if, for…) : touche Tab = 4 espaces.', questions: [
      { n: 16, type: 'pseudo', texte: 'Écris un algorithme qui lit trois notes, calcule leur moyenne et l’affiche. Ensuite, il affiche « Réussi » si la moyenne est de 50 ou plus, sinon « Échec ».' },
      { n: 17, type: 'python', texte: 'Écris un programme Python qui demande 10 nombres et affiche combien d’entre eux sont pairs. Aide : en Python, un nombre x est pair si x % 2 == 0.', exemple: '4\n7\n10\n3\n8\n1\n2\n9\n6\n5' },
      { n: 18, type: 'python', texte: 'Écris un programme Python qui demande l’âge de l’utilisateur. Il affiche « Tarif enfant » si l’âge est plus petit que 12, « Tarif aîné » si l’âge est de 65 ou plus, sinon « Tarif régulier ».', exemple: '15' }
    ] }
  ]
};
export const LETTRES = 'ABCDEFGHI';
