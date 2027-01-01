// The decoder keeps its own address in a variable, which webpack would fill in with the path of this file on the
// computer that built it. It only needs the address it runs from.
module.exports = (source) => source.replace("var _scriptDir = import.meta.url;", "var _scriptDir = self.location.href;");
