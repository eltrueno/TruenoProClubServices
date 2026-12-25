/** Un número con sus decimales, con coma: «7,2» (las notas y medias de las webs, la campana y el push) */
export const decimal = (n: number, digits = 1): string => n.toFixed(digits).replace(".", ",")
