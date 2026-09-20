package main

import (
	"math/rand"
	"strconv"
	"strings"
	"time"
)

// kata yang mudah dibaca/diucapkan agar password operator human-readable
var readableWords = []string{
	"merdeka", "garuda", "nusantara", "satria", "pelita", "senja",
	"cahaya", "kinara", "kelana", "bumi", "sejahtera", "cakra",
	"dwipa", "kartika", "gemilang", "surya", "purnama", "wibawa",
	"laksana", "bahari",
}

func capitalize(s string) string {
	if s == "" {
		return s
	}
	return strings.ToUpper(s[:1]) + s[1:]
}

// GenerateHumanReadablePassword menghasilkan password yang mudah dibaca,
// misalnya "GarudaNusantara47!" — kombinasi dua kata + angka + simbol.
func GenerateHumanReadablePassword() string {
	rnd := rand.New(rand.NewSource(time.Now().UnixNano()))
	a := readableWords[rnd.Intn(len(readableWords))]
	b := readableWords[rnd.Intn(len(readableWords))]
	for b == a {
		b = readableWords[rnd.Intn(len(readableWords))]
	}
	num := rnd.Intn(90) + 10 // 10 - 99
	syms := "!@#$%&*"
	sym := string(syms[rnd.Intn(len(syms))])
	return capitalize(a) + capitalize(b) + strconv.Itoa(num) + sym
}