declare global {
	namespace App {
		interface Locals {
			db: import('better-sqlite3').Database;
		}
	}
}

export {};
