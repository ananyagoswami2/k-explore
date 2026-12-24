ALTER TABLE bookings ADD UNIQUE (id,tier);
CREATE TABLE seats (
 tier uuid NOT NULL,
 number integer NOT NULL CHECK(number>0),
 booking uuid NOT NULL,
 PRIMARY KEY(tier,number),
 FOREIGN KEY(booking,tier) REFERENCES bookings(id,tier) ON DELETE CASCADE
);
CREATE INDEX seat_booking ON seats(booking);
INSERT INTO seats(tier,number,booking)
 SELECT tier,row_number() OVER (PARTITION BY tier ORDER BY id),id
 FROM bookings CROSS JOIN LATERAL generate_series(1,quantity);
