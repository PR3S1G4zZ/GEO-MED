package config

import (
	"strings"
	"testing"
)

func TestActorSurveyTestNeverEnablesOutsideAllowedEnvironments(t *testing.T) {
	for _, test := range []struct {
		name, apiEnv, railwayEnv, flag string
		want                           bool
	}{
		{"local development", "development", "", "true", true},
		{"local tests", "test", "", "true", true},
		{"local production", "production", "", "true", false},
		{"unknown", "staging", "", "true", false},
		{"Railway Develop with hardened API", "production", "Develop", "true", true},
		{"Railway Production overrides dev default", "development", "Production", "true", false},
		{"Railway unrecognized environment", "development", "Preview", "true", false},
		{"Railway staging", "development", "staging", "true", true},
		{"Develop without flag", "development", "Develop", "", false},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Setenv("API_ENV", test.apiEnv)
			t.Setenv("RAILWAY_ENVIRONMENT_NAME", test.railwayEnv)
			t.Setenv("ACTOR_SURVEY_TEST", test.flag)
			t.Setenv("DATABASE_URL", "postgres://unused")
			t.Setenv("JWT_SECRET", strings.Repeat("a", 40))
			t.Setenv("FILE_SIGNING_SECRET", strings.Repeat("b", 40))
			cfg, err := Load()
			if err != nil {
				t.Fatal(err)
			}
			if cfg.ActorSurveyTest != test.want {
				t.Errorf("ActorSurveyTest=%v, want %v", cfg.ActorSurveyTest, test.want)
			}
		})
	}
}
