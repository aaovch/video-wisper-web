/** @param {string[]} names */
export function authorNames(names) {
	return [...new Set(names
		.filter(name => name && name !== 'Фехтовальный клуб NoName')
		.map(name => {
			if (name === 'Петр Васильев') return 'Пётр Васильев';
			if (name === 'Кашицын') return 'Иван Кашицын';
			return name;
		}))];
}
