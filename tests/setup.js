process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://urlshortner:urlshortner@localhost:5432/urlshortner';
process.env.PORT = process.env.PORT || '0';
