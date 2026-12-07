package core

import "testing"

func TestParseConfigURL(t *testing.T) {
	cases := []struct {
		in      string
		want    ConfigURL
		api     string
		wantErr bool
	}{
		{in: "https://github.com/acme", want: ConfigURL{Scheme: "https", Host: "github.com", Owner: "acme"}, api: "https://api.github.com"},
		{in: "https://github.com/acme/", want: ConfigURL{Scheme: "https", Host: "github.com", Owner: "acme"}, api: "https://api.github.com"},
		{in: " https://GitHub.com/acme/widgets.git ", want: ConfigURL{Scheme: "https", Host: "github.com", Owner: "acme", Repo: "widgets"}, api: "https://api.github.com"},
		{in: "https://ghe.example.com/team/repo.x", want: ConfigURL{Scheme: "https", Host: "ghe.example.com", Owner: "team", Repo: "repo.x"}, api: "https://ghe.example.com/api/v3"},
		{in: "https://acme.ghe.com/team", want: ConfigURL{Scheme: "https", Host: "acme.ghe.com", Owner: "team"}, api: "https://api.acme.ghe.com"},
		{in: "", wantErr: true},
		{in: "github.com/acme", wantErr: true},
		{in: "ftp://github.com/acme", wantErr: true},
		{in: "http://github.com/acme", wantErr: true},
		{in: "https://github.com/", wantErr: true},
		{in: "https://github.com/a/b/c", wantErr: true},
		{in: "https://github.com/enterprises/big", wantErr: true},
		{in: "https://github.com/acme?x=1", wantErr: true},
		{in: "https://user:pw@github.com/acme", wantErr: true},
		{in: "https://github.com/-bad", wantErr: true},
		{in: "https://github.com/acme/bad name", wantErr: true},
	}
	for _, tc := range cases {
		got, err := ParseConfigURL(tc.in)
		if tc.wantErr {
			if err == nil {
				t.Errorf("ParseConfigURL(%q) = %+v, want error", tc.in, got)
			}
			continue
		}
		if err != nil {
			t.Errorf("ParseConfigURL(%q): %v", tc.in, err)
			continue
		}
		if got != tc.want {
			t.Errorf("ParseConfigURL(%q) = %+v, want %+v", tc.in, got, tc.want)
		}
		if got.APIBaseURL() != tc.api {
			t.Errorf("APIBaseURL(%q) = %s, want %s", tc.in, got.APIBaseURL(), tc.api)
		}
	}
}
