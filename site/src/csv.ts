type Cell = string | number | null;
export type Rows = Cell[][];

function field(value: Cell)
{
	if (value === null) return "";
	if (typeof value === "number") return String(value).replace(".", ",");
	const text = /^\s*[=+@-]/u.test(value) ? "'" + value : value;
	return '"' + text.replaceAll('"', '""') + '"';
}

export function csv(rows: Rows)
{
	return "\uFEFF" + rows.map(row => row.map(field).join(";")).join("\r\n") + "\r\n";
}

export function download(name: string, rows: Rows)
{
	const file = new Blob([csv(rows)], { type: "text/csv;charset=utf-8" });
	const link = document.createElement("a");
	link.href = URL.createObjectURL(file);
	link.download = name + ".csv";
	document.body.append(link);
	link.click();
	link.remove();
	window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
