package core

// Truncate cuts s to n runes and appends "..." if it cut anything. Used to bound upstream error
// text before it reaches pool errors or API responses. Runes, not bytes, so the result stays
// valid UTF-8.
func Truncate(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n]) + "..."
}
